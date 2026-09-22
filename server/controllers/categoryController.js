const Category = require('../models/Category');
const UserPaper = require('../models/UserPaper');

exports.getMyCategories = async (req, res) => {
  try {
    const categories = await Category.find({ userId: req.user._id });
    res.json(categories.map(c => ({ name: c.name, icon: c.icon })));
  } catch (err) {
    console.error('getMyCategories error:', err);
    res.status(500).json({ error: 'Could not load categories.' });
  }
};

exports.saveCategory = async (req, res) => {
  try {
    const { name, icon } = req.body;
    if (!name || !name.trim()) {
      return res.status(400).json({ error: 'Category name is required.' });
    }
    const trimmedName = name.trim();
    const finalIcon = icon && icon.trim() ? icon.trim() : 'bookmark';

    const category = await Category.findOneAndUpdate(
      { userId: req.user._id, name: trimmedName },
      { icon: finalIcon },
      { upsert: true, new: true, setDefaultsOnInsert: true }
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
    const oldName = req.params.name;
    const { name, icon } = req.body;

    if (!name || !name.trim()) {
      return res.status(400).json({ error: 'Category name is required.' });
    }
    const newName = name.trim();
    const finalIcon = icon && icon.trim() ? icon.trim() : 'bookmark';

    const existing = await Category.findOne({ userId: req.user._id, name: oldName });
    if (!existing) {
      return res.status(404).json({ error: 'Category not found.' });
    }

    if (newName !== oldName) {
      const conflict = await Category.findOne({ userId: req.user._id, name: newName });
      if (conflict) {
        return res.status(409).json({ error: 'A category with that name already exists.' });
      }
    }

    existing.name = newName;
    existing.icon = finalIcon;
    await existing.save();

    if (newName !== oldName) {
      await UserPaper.updateMany(
        { userId: req.user._id, category: oldName },
        { $set: { category: newName } }
      );
    }

    res.json({ name: existing.name, icon: existing.icon });
  } catch (err) {
    console.error('updateCategory error:', err);
    res.status(500).json({ error: 'Could not update the category.' });
  }
};

exports.deleteCategory = async (req, res) => {
  try {
    const { name } = req.params;
    const result = await Category.findOneAndDelete({
      userId: req.user._id,
      name
    });
    if (!result) {
      return res.status(404).json({ error: 'Category not found.' });
    }
    res.json({ message: 'Category icon reset.' });
  } catch (err) {
    console.error('deleteCategory error:', err);
    res.status(500).json({ error: 'Could not remove the category.' });
  }
};