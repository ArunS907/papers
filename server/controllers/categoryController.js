const Category = require('../models/Category');
const UserPaper = require('../models/UserPaper');
const { getResearchSubjectId } = require('../middleware/identityContext');

const MAX_CATEGORY_LENGTH = 80;
const MAX_ICON_LENGTH = 64;
const CATEGORY_CONTROL_CHARS = /[\u0000-\u001f\u007f]/u;

function validateCategoryName(raw) {
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Category name must be a non-empty string.' };
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, error: 'Category name is required.' };
  }
  if (trimmed.length > MAX_CATEGORY_LENGTH) {
    return { ok: false, error: `Category name must be ${MAX_CATEGORY_LENGTH} characters or fewer.` };
  }
  if (CATEGORY_CONTROL_CHARS.test(raw)) {
    return { ok: false, error: 'Category name contains invalid characters.' };
  }
  return { ok: true, value: trimmed };
}

function validateCategoryIcon(raw) {
  if (raw === undefined || raw === null) {
    return { ok: true, value: 'bookmark' };
  }
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Category icon must be a string.' };
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: true, value: 'bookmark' };
  }
  if (trimmed.length > MAX_ICON_LENGTH || CATEGORY_CONTROL_CHARS.test(raw)) {
    return { ok: false, error: 'Category icon is invalid.' };
  }
  return { ok: true, value: trimmed };
}

exports.getMyCategories = async (req, res) => {
  try {
    const categories = await Category.find({ userId: getResearchSubjectId(req) });
    res.json(categories.map(c => ({ name: c.name, icon: c.icon })));
  } catch (err) {
    console.error('getMyCategories error:', err);
    res.status(500).json({ error: 'Could not load categories.' });
  }
};

exports.saveCategory = async (req, res) => {
  try {
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
      return res.status(400).json({ error: 'Category payload must be a JSON object.' });
    }
    const nameCheck = validateCategoryName(req.body.name);
    if (!nameCheck.ok) {
      return res.status(400).json({ error: nameCheck.error });
    }
    const iconCheck = validateCategoryIcon(req.body.icon);
    if (!iconCheck.ok) {
      return res.status(400).json({ error: iconCheck.error });
    }
    const subjectId = getResearchSubjectId(req);
    const trimmedName = nameCheck.value;
    const finalIcon = iconCheck.value;

    // Reuse an existing category if one matches case-insensitively so we
    // never create duplicate case-variant categories for the same user.
    const userCategories = typeof Category.find === 'function'
      ? await Category.find({ userId: subjectId })
      : [];
    const existingMatch = Array.isArray(userCategories)
      ? userCategories.find(c => typeof c.name === 'string' && c.name.trim().toLowerCase() === trimmedName.toLowerCase())
      : null;
    const targetName = existingMatch ? existingMatch.name : trimmedName;

    const category = await Category.findOneAndUpdate(
      { userId: subjectId, name: targetName },
      { $set: { icon: finalIcon } },
      { upsert: true, new: true, setDefaultsOnInsert: true, runValidators: true }
    );

    res.json({ name: category.name, icon: category.icon });
  } catch (err) {
    console.error('saveCategory error:', err);
    res.status(500).json({ error: 'Could not save the category icon.' });
  }
};

// NEW — rename a category and/or change its icon. If the name changes,
// every UserPaper currently using the old category name is updated to
// the new one, so papers never get silently orphaned from their category.
exports.updateCategory = async (req, res) => {
  try {
    const oldName = typeof req.params.name === 'string' ? req.params.name.trim() : '';
    const subjectId = getResearchSubjectId(req);
    if (!oldName) {
      return res.status(404).json({ error: 'Category not found.' });
    }
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
      return res.status(400).json({ error: 'Category payload must be a JSON object.' });
    }
    const nameCheck = validateCategoryName(req.body.name);
    if (!nameCheck.ok) {
      return res.status(400).json({ error: nameCheck.error });
    }
    const iconCheck = validateCategoryIcon(req.body.icon);
    if (!iconCheck.ok) {
      return res.status(400).json({ error: iconCheck.error });
    }
    const newName = nameCheck.value;
    const finalIcon = iconCheck.value;

    const existing = await Category.findOne({ userId: subjectId, name: oldName });
    if (!existing) {
      return res.status(404).json({ error: 'Category not found.' });
    }

    if (newName !== oldName && newName.toLowerCase() !== oldName.toLowerCase()) {
      const userCategories = typeof Category.find === 'function'
        ? await Category.find({ userId: subjectId })
        : [];
      const conflict = Array.isArray(userCategories)
        ? userCategories.find(c => typeof c.name === 'string' && c.name.trim().toLowerCase() === newName.toLowerCase())
        : await Category.findOne({ userId: subjectId, name: newName });
      if (conflict) {
        return res.status(409).json({ error: 'A category with that name already exists.' });
      }
    }

    const previousName = existing.name;
    const previousIcon = existing.icon;
    existing.name = newName;
    existing.icon = finalIcon;
    await existing.save();

    if (newName !== oldName) {
      try {
        await UserPaper.updateMany(
          { userId: subjectId, category: oldName },
          { $set: { category: newName } }
        );
      } catch (reassignErr) {
        // Conditional, ownership-scoped compensation: restore only if the
        // category document still matches the exact state written by this
        // request, so concurrent renames or icon updates are never overwritten.
        let restored = null;
        if (typeof Category.findOneAndUpdate === 'function') {
          restored = await Category.findOneAndUpdate(
            { _id: existing._id, userId: subjectId, name: newName, icon: finalIcon },
            { $set: { name: previousName, icon: previousIcon } },
            { new: true, runValidators: true }
          ).catch(() => null);
        }
        if (!restored) {
          console.error('updateCategory error (partial failure, category changed concurrently or restore failed):', reassignErr);
          return res.status(500).json({
            code: 'CATEGORY_RENAME_PARTIAL_FAILURE',
            error: 'Could not finish updating papers for this category. Please refresh your categories and verify before retrying.'
          });
        }
        throw reassignErr;
      }
    }

    res.json({ name: existing.name, icon: existing.icon });
  } catch (err) {
    console.error('updateCategory error:', err);
    res.status(500).json({ error: 'Could not update the category.' });
  }
};

exports.deleteCategory = async (req, res) => {
  try {
    const name = typeof req.params.name === 'string' ? req.params.name.trim() : '';
    const subjectId = getResearchSubjectId(req);
    if (!name) {
      return res.status(404).json({ error: 'Category not found.' });
    }

    const existing = await Category.findOne({ userId: subjectId, name });
    if (!existing) {
      return res.status(404).json({ error: 'Category not found.' });
    }

    const inUseCount = await UserPaper.countDocuments({ userId: subjectId, category: name });
    let replacementName = null;

    if (inUseCount > 0) {
      const rawReplacement = req.body?.replacementCategory ?? req.query?.replacementCategory;
      if (rawReplacement === undefined || rawReplacement === null) {
        return res.status(409).json({
          code: 'CATEGORY_IN_USE',
          paperCount: inUseCount,
          error: `This category is assigned to ${inUseCount} paper(s). Choose a replacement category before deleting it.`
        });
      }
      if (typeof rawReplacement !== 'string') {
        return res.status(400).json({
          code: 'INVALID_REPLACEMENT_CATEGORY',
          error: 'Replacement category must be a non-empty string.'
        });
      }

      const trimmedReplacement = rawReplacement.trim();
      if (!trimmedReplacement) {
        return res.status(400).json({
          code: 'INVALID_REPLACEMENT_CATEGORY',
          error: 'Replacement category cannot be empty.'
        });
      }
      if (trimmedReplacement.length > MAX_CATEGORY_LENGTH) {
        return res.status(400).json({
          code: 'INVALID_REPLACEMENT_CATEGORY',
          error: `Replacement category must be ${MAX_CATEGORY_LENGTH} characters or fewer.`
        });
      }
      if (trimmedReplacement.toLowerCase() === name.toLowerCase()) {
        return res.status(400).json({
          code: 'INVALID_REPLACEMENT_CATEGORY',
          error: 'Replacement category must be different from the category being deleted.'
        });
      }

      // Reuse an existing category if one matches case-insensitively so we
      // never create duplicate case-variant categories.
      const userCategories = await Category.find({ userId: subjectId });
      const existingMatch = userCategories.find(
        c => typeof c.name === 'string' && c.name.trim().toLowerCase() === trimmedReplacement.toLowerCase()
      );
      replacementName = existingMatch ? existingMatch.name : trimmedReplacement;
      const createdReplacement = !existingMatch;

      if (createdReplacement) {
        await Category.findOneAndUpdate(
          { userId: subjectId, name: replacementName },
          { $setOnInsert: { icon: 'bookmark' } },
          { upsert: true, new: true, setDefaultsOnInsert: true, runValidators: true }
        );
      }

      try {
        await UserPaper.updateMany(
          { userId: subjectId, category: name },
          { $set: { category: replacementName } }
        );
      } catch (reassignErr) {
        // Best-effort cleanup only if we newly created the replacement and no
        // papers reference it; never delete a pre-existing or in-use category.
        if (createdReplacement) {
          const usedNow = await UserPaper.countDocuments({ userId: subjectId, category: replacementName }).catch(() => 1);
          if (usedNow === 0) {
            await Category.findOneAndDelete({ userId: subjectId, name: replacementName }).catch(() => {});
          }
        }
        throw reassignErr;
      }
    }

    const result = await Category.findOneAndDelete({
      userId: subjectId,
      name
    });
    if (!result) {
      return res.status(404).json({ error: 'Category not found.' });
    }

    res.json({
      message: 'Category removed.',
      reassignedCount: inUseCount,
      ...(replacementName ? { replacementCategory: replacementName } : {})
    });
  } catch (err) {
    console.error('deleteCategory error:', err);
    res.status(500).json({ error: 'Could not remove the category.' });
  }
};
