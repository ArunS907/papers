const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { Types } = require('mongoose');

const Category = require('../server/models/Category');
const UserPaper = require('../server/models/UserPaper');
const categoryController = require('../server/controllers/categoryController');

function makeIdentityReq(userId, { params = {}, body = {}, query = {} } = {}) {
  const req = { params, body, query };
  const { createIdentityResolver } = require('../server/middleware/identityContext');
  const resolver = createIdentityResolver({
    identityProvider: 'development',
    developmentIdentityUserId: userId.toHexString()
  });
  resolver(req, {}, () => {});
  return req;
}

function makeRes() {
  return {
    statusCode: 200,
    payload: null,
    status(code) { this.statusCode = code; return this; },
    json(data) { this.payload = data; return this; }
  };
}

function withMockedModels(
  initialCategories,
  initialPapers,
  { failUpsert = false, failUpdateMany = false, failDeleteFor = null } = {}
) {
  const categories = initialCategories.map(c => ({ ...c, save: async function () { return this; } }));
  const papers = initialPapers.map(p => ({ ...p }));
  let upsertOptionsSeen = null;

  const orig = {
    catFind: Category.find,
    catFindOne: Category.findOne,
    catFindOneAndUpdate: Category.findOneAndUpdate,
    catFindOneAndDelete: Category.findOneAndDelete,
    upCountDocuments: UserPaper.countDocuments,
    upUpdateMany: UserPaper.updateMany
  };

  const matchUser = (a, b) => String(a) === String(b);

  Category.find = async (filter) => categories.filter(c => matchUser(c.userId, filter.userId));
  Category.findOne = async (filter) => categories.find(c =>
    matchUser(c.userId, filter.userId) && c.name === filter.name) || null;
  Category.findOneAndUpdate = async (filter, update, options) => {
    upsertOptionsSeen = options || null;
    if (failUpsert) throw new Error('Simulated upsert failure');
    let doc = categories.find(c => matchUser(c.userId, filter.userId) && c.name === filter.name);
    if (!doc) {
      doc = {
        userId: filter.userId,
        name: filter.name,
        icon: update.$setOnInsert?.icon || update.icon || 'bookmark',
        save: async function () { return this; }
      };
      categories.push(doc);
    } else if (update.icon) {
      doc.icon = update.icon;
    }
    return doc;
  };
  Category.findOneAndDelete = async (filter) => {
    if (failDeleteFor && filter.name === failDeleteFor) {
      throw new Error('Simulated delete failure');
    }
    const idx = categories.findIndex(c => matchUser(c.userId, filter.userId) && c.name === filter.name);
    if (idx === -1) return null;
    const [removed] = categories.splice(idx, 1);
    return removed;
  };
  UserPaper.countDocuments = async (filter) => papers.filter(p =>
    matchUser(p.userId, filter.userId) && p.category === filter.category).length;
  UserPaper.updateMany = async (filter, update) => {
    if (failUpdateMany) throw new Error('Simulated DB failure');
    let modifiedCount = 0;
    for (const p of papers) {
      if (matchUser(p.userId, filter.userId) && p.category === filter.category) {
        p.category = update.$set.category;
        modifiedCount += 1;
      }
    }
    return { modifiedCount };
  };

  return {
    categories,
    papers,
    getUpsertOptions: () => upsertOptionsSeen,
    restore() {
      Category.find = orig.catFind;
      Category.findOne = orig.catFindOne;
      Category.findOneAndUpdate = orig.catFindOneAndUpdate;
      Category.findOneAndDelete = orig.catFindOneAndDelete;
      UserPaper.countDocuments = orig.upCountDocuments;
      UserPaper.updateMany = orig.upUpdateMany;
    }
  };
}

test('replacement validation rejects exact match, case-only match, empty/whitespace, non-string, and over-80-char inputs while accepting 80-char limit', async () => {
  const userA = new Types.ObjectId();
  const store = withMockedModels(
    [{ userId: userA, name: 'Physics', icon: 'atom' }],
    [{ userId: userA, paperId: new Types.ObjectId(), category: 'Physics' }]
  );

  try {
    for (const bad of ['Physics', 'physics', '  PHYSICS  ', '', '   ', 123, 'x'.repeat(81)]) {
      const res = makeRes();
      await categoryController.deleteCategory(
        makeIdentityReq(userA, { params: { name: 'Physics' }, body: { replacementCategory: bad } }),
        res
      );
      assert.equal(res.statusCode, 400);
      assert.equal(res.payload.code, 'INVALID_REPLACEMENT_CATEGORY');
    }

    const maxName = 'A'.repeat(80);
    const resOk = makeRes();
    await categoryController.deleteCategory(
      makeIdentityReq(userA, { params: { name: 'Physics' }, body: { replacementCategory: ` ${maxName} ` } }),
      resOk
    );
    assert.equal(resOk.statusCode, 200);
    assert.equal(resOk.payload.replacementCategory, maxName);
    assert.equal(store.getUpsertOptions()?.runValidators, true);
    assert.equal(store.papers[0].category, maxName);
  } finally {
    store.restore();
  }
});

test('existing replacement category is reused case-insensitively without creating duplicates and cross-user isolation holds', async () => {
  const userA = new Types.ObjectId();
  const userB = new Types.ObjectId();
  const paperId1 = new Types.ObjectId();
  const paperId2 = new Types.ObjectId();
  const dateAdded = new Date('2026-01-01T00:00:00Z');

  const store = withMockedModels(
    [
      { userId: userA, name: 'Physics', icon: 'atom' },
      { userId: userA, name: 'General', icon: 'bookmark' },
      { userId: userB, name: 'Physics', icon: 'atom' }
    ],
    [
      {
        userId: userA,
        paperId: paperId1,
        category: 'Physics',
        readingStatus: 'in-progress',
        tags: ['quantum'],
        personalNotes: 'Keep these notes',
        dateAdded
      },
      {
        userId: userB,
        paperId: paperId2,
        category: 'Physics',
        readingStatus: 'to-read',
        tags: [],
        personalNotes: 'User B paper',
        dateAdded
      }
    ]
  );

  try {
    // Omitted replacementCategory -> 409 CATEGORY_IN_USE
    const res409 = makeRes();
    await categoryController.deleteCategory(makeIdentityReq(userA, { params: { name: 'Physics' } }), res409);
    assert.equal(res409.statusCode, 409);
    assert.equal(res409.payload.code, 'CATEGORY_IN_USE');

    // Supplying 'general' reuses existing 'General' (no duplicate 'general' created)
    const res200 = makeRes();
    await categoryController.deleteCategory(
      makeIdentityReq(userA, { params: { name: 'Physics' }, body: { replacementCategory: 'general' } }),
      res200
    );
    assert.equal(res200.statusCode, 200);
    assert.equal(res200.payload.replacementCategory, 'General');
    assert.equal(store.categories.filter(c => String(c.userId) === String(userA)).length, 1);

    const userAPaper = store.papers.find(p => String(p.userId) === String(userA));
    assert.equal(userAPaper.category, 'General');
    assert.equal(userAPaper.personalNotes, 'Keep these notes');
    assert.equal(userAPaper.dateAdded, dateAdded);

    // User B untouched
    const userBPaper = store.papers.find(p => String(p.userId) === String(userB));
    assert.equal(userBPaper.category, 'Physics');
    assert.ok(store.categories.some(c => String(c.userId) === String(userB) && c.name === 'Physics'));

    // Repeated DELETE returns 404 cleanly
    const resRepeat = makeRes();
    await categoryController.deleteCategory(
      makeIdentityReq(userA, { params: { name: 'Physics' }, body: { replacementCategory: 'General' } }),
      resRepeat
    );
    assert.equal(resRepeat.statusCode, 404);

    // syncCategoriesFromPapers does not recreate 'Physics'
    const sharedSource = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'utils', 'shared.js'), 'utf8');
    const savedCalls = [];
    const ctx = {
      document: { createElement: () => ({}) },
      csrfFetch: async (url, opts) => {
        savedCalls.push({ url, body: JSON.parse(opts.body) });
        return { ok: true };
      },
      fetch: async () => ({ ok: true, json: async () => [] })
    };
    vm.runInNewContext(sharedSource, ctx);
    const iconMap = { general: 'bookmark' };
    await ctx.syncCategoriesFromPapers([userAPaper], iconMap);
    assert.equal(savedCalls.length, 0);
  } finally {
    store.restore();
  }
});

test('partial failure handling: upsert failure, updateMany failure cleanup, and delete failure retry safety', async () => {
  const userA = new Types.ObjectId();

  // 1. Replacement upsert failure -> 500, original category & paper intact
  const upsertFailStore = withMockedModels(
    [{ userId: userA, name: 'Physics', icon: 'atom' }],
    [{ userId: userA, paperId: new Types.ObjectId(), category: 'Physics' }],
    { failUpsert: true }
  );
  try {
    const res = makeRes();
    await categoryController.deleteCategory(
      makeIdentityReq(userA, { params: { name: 'Physics' }, body: { replacementCategory: 'BrandNew' } }),
      res
    );
    assert.equal(res.statusCode, 500);
    assert.equal(upsertFailStore.categories.length, 1);
    assert.equal(upsertFailStore.papers[0].category, 'Physics');
  } finally {
    upsertFailStore.restore();
  }

  // 2a. updateMany failure with newly created replacement -> cleans up unused new replacement
  const reassignFailNew = withMockedModels(
    [{ userId: userA, name: 'Physics', icon: 'atom' }],
    [{ userId: userA, paperId: new Types.ObjectId(), category: 'Physics' }],
    { failUpdateMany: true }
  );
  try {
    const res = makeRes();
    await categoryController.deleteCategory(
      makeIdentityReq(userA, { params: { name: 'Physics' }, body: { replacementCategory: 'TempNew' } }),
      res
    );
    assert.equal(res.statusCode, 500);
    assert.deepEqual(reassignFailNew.categories.map(c => c.name), ['Physics']);
    assert.equal(reassignFailNew.papers[0].category, 'Physics');
  } finally {
    reassignFailNew.restore();
  }

  // 2b. updateMany failure with pre-existing replacement -> does NOT delete pre-existing replacement
  const reassignFailExisting = withMockedModels(
    [{ userId: userA, name: 'Physics', icon: 'atom' }, { userId: userA, name: 'General', icon: 'bookmark' }],
    [{ userId: userA, paperId: new Types.ObjectId(), category: 'Physics' }],
    { failUpdateMany: true }
  );
  try {
    const res = makeRes();
    await categoryController.deleteCategory(
      makeIdentityReq(userA, { params: { name: 'Physics' }, body: { replacementCategory: 'General' } }),
      res
    );
    assert.equal(res.statusCode, 500);
    assert.deepEqual(reassignFailExisting.categories.map(c => c.name), ['Physics', 'General']);
  } finally {
    reassignFailExisting.restore();
  }

  // 3. Original category delete failure after reassignment -> 500, retry succeeds cleanly
  let deleteShouldFail = true;
  const deleteFailStore = withMockedModels(
    [{ userId: userA, name: 'Physics', icon: 'atom' }, { userId: userA, name: 'General', icon: 'bookmark' }],
    [{ userId: userA, paperId: new Types.ObjectId(), category: 'Physics' }],
    { failDeleteFor: 'Physics' }
  );
  const origDelete = Category.findOneAndDelete;
  Category.findOneAndDelete = async (filter) => {
    if (deleteShouldFail && filter.name === 'Physics') throw new Error('Simulated delete failure');
    deleteFailStore.restore();
    const idx = deleteFailStore.categories.findIndex(c => c.name === filter.name);
    return idx === -1 ? null : deleteFailStore.categories.splice(idx, 1)[0];
  };
  try {
    const res500 = makeRes();
    await categoryController.deleteCategory(
      makeIdentityReq(userA, { params: { name: 'Physics' }, body: { replacementCategory: 'General' } }),
      res500
    );
    assert.equal(res500.statusCode, 500);
    assert.equal(deleteFailStore.papers[0].category, 'General');
    assert.ok(deleteFailStore.categories.some(c => c.name === 'Physics'));

    deleteShouldFail = false;
    Category.findOneAndDelete = origDelete;
    // Re-attach clean mock store for retry
    const retryStore = withMockedModels(deleteFailStore.categories, deleteFailStore.papers);
    try {
      const resRetry = makeRes();
      await categoryController.deleteCategory(
        makeIdentityReq(userA, { params: { name: 'Physics' } }),
        resRetry
      );
      assert.equal(resRetry.statusCode, 200);
      assert.equal(resRetry.payload.reassignedCount, 0);
      assert.ok(!retryStore.categories.some(c => c.name === 'Physics'));
    } finally {
      retryStore.restore();
    }
  } finally {
    deleteFailStore.restore();
  }
});

test('existing category creation and rename cascade behavior remain intact', async () => {
  const userA = new Types.ObjectId();
  const store = withMockedModels([], [{ userId: userA, paperId: new Types.ObjectId(), category: 'OldCat' }]);
  try {
    const resCreate = makeRes();
    await categoryController.saveCategory(
      makeIdentityReq(userA, { body: { name: 'OldCat', icon: 'book' } }),
      resCreate
    );
    assert.equal(resCreate.statusCode, 200);
    assert.equal(resCreate.payload.name, 'OldCat');

    const resRename = makeRes();
    await categoryController.updateCategory(
      makeIdentityReq(userA, { params: { name: 'OldCat' }, body: { name: 'NewCat', icon: 'cpu' } }),
      resRename
    );
    assert.equal(resRename.statusCode, 200);
    assert.equal(resRename.payload.name, 'NewCat');
    assert.equal(store.papers[0].category, 'NewCat');
  } finally {
    store.restore();
  }
});
