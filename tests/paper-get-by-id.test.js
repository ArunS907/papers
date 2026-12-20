const test = require('node:test');
const assert = require('node:assert/strict');
const { Types } = require('mongoose');

const UserPaper = require('../server/models/UserPaper');
const paperController = require('../server/controllers/paperController');
const { createIdentityResolver } = require('../server/middleware/identityContext');

function makeIdentityReq(userId, idParam) {
  const req = { params: idParam === undefined ? {} : { id: idParam } };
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

test('getPaperById rejects malformed and empty IDs with 404 before querying MongoDB', async () => {
  const userA = new Types.ObjectId();
  const origFindOne = UserPaper.findOne;
  let findOneCalls = 0;

  UserPaper.findOne = () => {
    findOneCalls += 1;
    throw new Error('UserPaper.findOne must not be called for malformed IDs');
  };

  try {
    for (const badId of ['not-an-object-id', '12345', 'g'.repeat(24), '', '   ', undefined]) {
      const res = makeRes();
      await paperController.getPaperById(makeIdentityReq(userA, badId), res);
      assert.equal(res.statusCode, 404);
      assert.deepEqual(res.payload, { error: 'Paper not found in your library.' });
    }
    assert.equal(findOneCalls, 0);
  } finally {
    UserPaper.findOne = origFindOne;
  }
});

test('getPaperById enforces authenticated-user ownership and preserves DTO format', async () => {
  const userA = new Types.ObjectId();
  const userB = new Types.ObjectId();
  const entryAId = new Types.ObjectId();
  const entryBId = new Types.ObjectId();
  const missingId = new Types.ObjectId();
  const paperId = new Types.ObjectId();
  const dateAdded = new Date('2026-02-01T00:00:00Z');

  const entries = [
    {
      _id: entryAId,
      userId: userA,
      category: 'Physics',
      tags: ['optics'],
      readingStatus: 'in-progress',
      personalNotes: 'Note A',
      dateAdded,
      paperId: {
        _id: paperId,
        title: 'Quantum Optics',
        authors: ['Alice', 'Bob'],
        doi: '10.1000/test',
        publicationDate: '2025-01-01',
        journal: 'Optica',
        url: 'https://example.org/paper',
        abstract: 'Abstract text',
        citationCount: 12
      }
    },
    {
      _id: entryBId,
      userId: userB,
      category: 'Biology',
      tags: [],
      readingStatus: 'to-read',
      personalNotes: 'Note B',
      dateAdded,
      paperId: {
        _id: paperId,
        title: 'Quantum Optics',
        authors: ['Alice', 'Bob']
      }
    }
  ];

  const origFindOne = UserPaper.findOne;
  UserPaper.findOne = (filter) => ({
    populate: async () => entries.find(
      e => String(e._id) === String(filter._id) && String(e.userId) === String(filter.userId)
    ) || null
  });

  try {
    // 1. Valid ObjectId with no matching paper -> 404
    const resMissing = makeRes();
    await paperController.getPaperById(makeIdentityReq(userA, missingId.toHexString()), resMissing);
    assert.equal(resMissing.statusCode, 404);
    assert.deepEqual(resMissing.payload, { error: 'Paper not found in your library.' });

    // 2. Valid ObjectId belonging to another user -> identical 404
    const resCross = makeRes();
    await paperController.getPaperById(makeIdentityReq(userA, entryBId.toHexString()), resCross);
    assert.equal(resCross.statusCode, 404);
    assert.deepEqual(resCross.payload, { error: 'Paper not found in your library.' });

    // 3. Valid ObjectId belonging to authenticated user -> 200 shaped DTO
    const resOk = makeRes();
    await paperController.getPaperById(makeIdentityReq(userA, entryAId.toHexString()), resOk);
    assert.equal(resOk.statusCode, 200);
    assert.equal(resOk.payload.id, entryAId);
    assert.equal(resOk.payload.paperId, paperId);
    assert.equal(resOk.payload.title, 'Quantum Optics');
    assert.equal(resOk.payload.author, 'Alice, Bob');
    assert.equal(resOk.payload.category, 'Physics');
    assert.equal(resOk.payload.readingStatus, 'in-progress');
    assert.deepEqual(resOk.payload.tags, ['optics']);
    assert.equal(resOk.payload.notes, 'Note A');
  } finally {
    UserPaper.findOne = origFindOne;
  }
});
