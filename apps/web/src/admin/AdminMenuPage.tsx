import type { MenuCategoryDto, MenuItemDto } from '@restaurant-saas/shared';
import { Edit2, Plus, Trash2, Upload } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import { MenuItemImage } from '../components/MenuItemImage';
import { Button } from '../components/ui/Button';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { Input, Textarea } from '../components/ui/Input';
import { Modal } from '../components/ui/Modal';
import { EmptyState, ErrorState, LoadingState } from '../components/ui/StateViews';
import { StatusBadge } from '../components/ui/StatusBadge';
import { useAuth, useToast } from '../contexts/contextStore';
import { ApiClientError } from '../services/apiClient';
import {
  createCategoryApi,
  createMenuItemApi,
  deleteCategoryApi,
  deleteMenuItemApi,
  listCategoriesApi,
  listMenuItemsApi,
  toggleMenuItemAvailabilityApi,
  updateCategoryApi,
  updateMenuItemApi,
  uploadMenuImageApi,
} from '../services/menuService';
import { cn, formatCurrency } from '../utils/format';

export function AdminMenuPage() {
  const { restaurant } = useAuth();
  const { notify } = useToast();

  const [categories, setCategories] = useState<MenuCategoryDto[]>([]);
  const [items, setItems] = useState<MenuItemDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('ALL');

  // Category modal state
  const [categoryModalOpen, setCategoryModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<MenuCategoryDto | null>(null);
  const [catName, setCatName] = useState('');
  const [catDescription, setCatDescription] = useState('');
  const [catDisplayOrder, setCatDisplayOrder] = useState('0');
  const [catIsActive, setCatIsActive] = useState(true);
  const [savingCategory, setSavingCategory] = useState(false);
  const [catFormError, setCatFormError] = useState<string | null>(null);
  const [deletingCategory, setDeletingCategory] = useState<MenuCategoryDto | null>(null);

  // Item modal state
  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<MenuItemDto | null>(null);
  const [itemCategoryId, setItemCategoryId] = useState('');
  const [itemName, setItemName] = useState('');
  const [itemDescription, setItemDescription] = useState('');
  const [itemPrice, setItemPrice] = useState('');
  const [itemImageUrl, setItemImageUrl] = useState('');
  const [itemPrepMins, setItemPrepMins] = useState('');
  const [itemIsVeg, setItemIsVeg] = useState(true);
  const [itemIsAvailable, setItemIsAvailable] = useState(true);
  const [savingItem, setSavingItem] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [itemFormError, setItemFormError] = useState<string | null>(null);
  const [deletingItem, setDeletingItem] = useState<MenuItemDto | null>(null);
  const [togglingItemId, setTogglingItemId] = useState<string | null>(null);

  const loadMenu = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [cats, menuItems] = await Promise.all([listCategoriesApi(true), listMenuItemsApi()]);
      setCategories(cats);
      setItems(menuItems);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load menu.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMenu();
  }, [loadMenu]);

  const categoryMap = useMemo(() => new Map(categories.map((c) => [c.id, c.name])), [categories]);

  const filteredItems = useMemo(() => {
    if (selectedCategoryId === 'ALL') {
      return items;
    }
    return items.filter((item) => item.categoryId === selectedCategoryId);
  }, [items, selectedCategoryId]);

  const openAddCategory = () => {
    setEditingCategory(null);
    setCatName('');
    setCatDescription('');
    setCatDisplayOrder(String(categories.length + 1));
    setCatIsActive(true);
    setCatFormError(null);
    setCategoryModalOpen(true);
  };

  const openEditCategory = (cat: MenuCategoryDto) => {
    setEditingCategory(cat);
    setCatName(cat.name);
    setCatDescription(cat.description ?? '');
    setCatDisplayOrder(String(cat.displayOrder));
    setCatIsActive(cat.isActive);
    setCatFormError(null);
    setCategoryModalOpen(true);
  };

  const handleSaveCategory = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSavingCategory(true);
    setCatFormError(null);

    try {
      const payload = {
        name: catName.trim(),
        description: catDescription.trim() || null,
        displayOrder: Number.parseInt(catDisplayOrder, 10) || 0,
        isActive: catIsActive,
      };

      if (editingCategory) {
        await updateCategoryApi(editingCategory.id, payload);
        notify({ tone: 'success', title: 'Category updated' });
      } else {
        await createCategoryApi(payload);
        notify({ tone: 'success', title: 'Category created' });
      }
      setCategoryModalOpen(false);
      await loadMenu();
    } catch (err) {
      setCatFormError(err instanceof ApiClientError ? err.message : 'Unable to save category.');
    } finally {
      setSavingCategory(false);
    }
  };

  const handleConfirmDeleteCategory = async () => {
    if (!deletingCategory) {
      return;
    }
    setSavingCategory(true);
    try {
      await deleteCategoryApi(deletingCategory.id);
      notify({ tone: 'success', title: `Category "${deletingCategory.name}" deleted` });
      if (selectedCategoryId === deletingCategory.id) {
        setSelectedCategoryId('ALL');
      }
      setDeletingCategory(null);
      await loadMenu();
    } catch (err) {
      notify({
        tone: 'error',
        title: 'Cannot delete category',
        message: err instanceof ApiClientError ? err.message : 'Delete failed.',
      });
      setDeletingCategory(null);
    } finally {
      setSavingCategory(false);
    }
  };

  const openAddItem = () => {
    setEditingItem(null);
    setItemCategoryId(
      selectedCategoryId !== 'ALL' ? selectedCategoryId : (categories[0]?.id ?? ''),
    );
    setItemName('');
    setItemDescription('');
    setItemPrice('');
    setItemImageUrl('');
    setItemPrepMins('');
    setItemIsVeg(true);
    setItemIsAvailable(true);
    setItemFormError(null);
    setItemModalOpen(true);
  };

  const openEditItem = (item: MenuItemDto) => {
    setEditingItem(item);
    setItemCategoryId(item.categoryId);
    setItemName(item.name);
    setItemDescription(item.description ?? '');
    setItemPrice(item.price);
    setItemImageUrl(item.imageUrl ?? '');
    setItemPrepMins(
      item.preparationTimeMinutes !== null ? String(item.preparationTimeMinutes) : '',
    );
    setItemIsVeg(item.isVegetarian);
    setItemIsAvailable(item.isAvailable);
    setItemFormError(null);
    setItemModalOpen(true);
  };

  const handleSaveItem = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSavingItem(true);
    setItemFormError(null);

    try {
      const payload = {
        categoryId: itemCategoryId,
        name: itemName.trim(),
        description: itemDescription.trim() || null,
        price: Number.parseFloat(itemPrice),
        imageUrl: itemImageUrl.trim() || null,
        isVegetarian: itemIsVeg,
        isAvailable: itemIsAvailable,
        preparationTimeMinutes: itemPrepMins.trim() ? Number.parseInt(itemPrepMins, 10) : null,
      };

      if (editingItem) {
        await updateMenuItemApi(editingItem.id, payload);
        notify({ tone: 'success', title: 'Menu item updated' });
      } else {
        await createMenuItemApi(payload);
        notify({ tone: 'success', title: 'Menu item added' });
      }

      setItemModalOpen(false);
      await loadMenu();
    } catch (err) {
      setItemFormError(err instanceof ApiClientError ? err.message : 'Unable to save menu item.');
    } finally {
      setSavingItem(false);
    }
  };

  const handleUploadItemImage = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) {
      return;
    }

    if (!['image/webp', 'image/jpeg', 'image/png'].includes(file.type)) {
      setItemFormError('Please select a WebP, JPEG, or PNG image.');
      return;
    }

    if (file.size > 2 * 1024 * 1024) {
      setItemFormError('Image file must be 2 MB or smaller.');
      return;
    }

    setUploadingImage(true);
    setItemFormError(null);
    try {
      const uploaded = await uploadMenuImageApi(file);
      setItemImageUrl(uploaded.relativePath);
      notify({
        tone: 'success',
        title: 'Image uploaded',
        message: 'Save the menu item to apply the new dish photo.',
      });
    } catch (err) {
      setItemFormError(err instanceof ApiClientError ? err.message : 'Unable to upload image.');
    } finally {
      setUploadingImage(false);
    }
  };

  const handleToggleAvailability = async (item: MenuItemDto) => {
    setTogglingItemId(item.id);
    try {
      const updated = await toggleMenuItemAvailabilityApi(item.id, !item.isAvailable);
      setItems((prev) => prev.map((existing) => (existing.id === updated.id ? updated : existing)));
      notify({
        tone: 'success',
        title: `${updated.name} marked ${updated.isAvailable ? 'Available' : 'Unavailable'}`,
      });
    } catch (err) {
      notify({
        tone: 'error',
        title: 'Failed to toggle availability',
        message: err instanceof ApiClientError ? err.message : 'Request failed.',
      });
    } finally {
      setTogglingItemId(null);
    }
  };

  const handleConfirmDeleteItem = async () => {
    if (!deletingItem) {
      return;
    }
    setSavingItem(true);
    try {
      await deleteMenuItemApi(deletingItem.id);
      notify({ tone: 'success', title: `Menu item "${deletingItem.name}" deleted` });
      setDeletingItem(null);
      await loadMenu();
    } catch (err) {
      notify({
        tone: 'error',
        title: 'Cannot delete menu item',
        message: err instanceof ApiClientError ? err.message : 'Delete failed.',
      });
      setDeletingItem(null);
    } finally {
      setSavingItem(false);
    }
  };

  if (loading) {
    return <LoadingState message="Loading restaurant menu..." />;
  }

  if (error) {
    return (
      <ErrorState title="Unable to load menu" message={error} onRetry={() => void loadMenu()} />
    );
  }

  const currency = restaurant?.currency ?? 'INR';

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-charcoal">Menu Management</h1>
          <p className="text-sm text-muted-ink">
            Manage menu categories, dish pricing, photos, and availability.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={openAddCategory}>
            <Plus className="h-4 w-4" />
            Add Category
          </Button>
          <Button onClick={openAddItem} disabled={categories.length === 0}>
            <Plus className="h-4 w-4" />
            Add Menu Item
          </Button>
        </div>
      </div>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-ink">
          Categories ({categories.length})
        </h2>

        {categories.length === 0 ? (
          <EmptyState
            title="No categories yet"
            description="Create your first menu category (e.g., Starters or Beverages) before adding dishes."
            action={
              <Button onClick={openAddCategory}>
                <Plus className="h-4 w-4" />
                Add Category
              </Button>
            }
          />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {categories.map((cat) => (
              <div
                key={cat.id}
                className={cn(
                  'flex items-start justify-between gap-3 rounded-2xl border bg-card p-4',
                  selectedCategoryId === cat.id ? 'border-terracotta' : 'border-warm-border',
                )}
              >
                <button
                  type="button"
                  onClick={() =>
                    setSelectedCategoryId((prev) => (prev === cat.id ? 'ALL' : cat.id))
                  }
                  className="min-w-0 flex-1 cursor-pointer text-left"
                >
                  <div className="flex items-center gap-2">
                    <span className="truncate font-semibold text-charcoal">{cat.name}</span>
                    {!cat.isActive ? <StatusBadge label="Inactive" tone="neutral" /> : null}
                  </div>
                  <p className="mt-0.5 text-xs text-muted-ink">
                    Order #{cat.displayOrder}
                    {cat.description ? ` • ${cat.description}` : ''}
                  </p>
                </button>

                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    aria-label={`Edit ${cat.name}`}
                    onClick={() => openEditCategory(cat)}
                    className="rounded-lg p-1.5 text-muted-ink hover:bg-muted-surface hover:text-charcoal"
                  >
                    <Edit2 className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete ${cat.name}`}
                    onClick={() => setDeletingCategory(cat)}
                    className="rounded-lg p-1.5 text-muted-ink hover:bg-crimson-soft hover:text-crimson"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-ink">
            Menu Items ({filteredItems.length})
          </h2>
          {selectedCategoryId !== 'ALL' ? (
            <Button size="sm" variant="ghost" onClick={() => setSelectedCategoryId('ALL')}>
              Show All Categories
            </Button>
          ) : null}
        </div>

        {filteredItems.length === 0 ? (
          <EmptyState
            title="No menu items found"
            description="Add dishes to this category so diners can order from your table QR menu."
          />
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-warm-border bg-card">
            <table className="w-full min-w-[740px] text-left text-sm">
              <thead className="border-b border-warm-border bg-muted-surface/50 text-xs uppercase tracking-wider text-muted-ink">
                <tr>
                  <th className="px-4 py-3 font-semibold">Item</th>
                  <th className="px-4 py-3 font-semibold">Category</th>
                  <th className="px-4 py-3 font-semibold">Price</th>
                  <th className="px-4 py-3 font-semibold">Diet</th>
                  <th className="px-4 py-3 font-semibold">Availability</th>
                  <th className="px-4 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-warm-border">
                {filteredItems.map((item) => (
                  <tr key={item.id} className="hover:bg-cream/50">
                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-3">
                        <MenuItemImage src={item.imageUrl} alt={item.name} variant="thumb" />
                        <div className="min-w-0">
                          <p className="font-semibold text-charcoal">{item.name}</p>
                          {item.description ? (
                            <p className="max-w-xs truncate text-xs text-muted-ink">
                              {item.description}
                            </p>
                          ) : null}
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-muted-ink">
                      {categoryMap.get(item.categoryId) ?? '—'}
                    </td>
                    <td className="px-4 py-3.5 font-semibold text-charcoal">
                      {formatCurrency(item.price, currency)}
                    </td>
                    <td className="px-4 py-3.5">
                      <StatusBadge
                        label={item.isVegetarian ? 'Veg' : 'Non-Veg'}
                        tone={item.isVegetarian ? 'forest' : 'crimson'}
                      />
                    </td>
                    <td className="px-4 py-3.5">
                      <Button
                        size="sm"
                        variant="outline"
                        isLoading={togglingItemId === item.id}
                        onClick={() => void handleToggleAvailability(item)}
                      >
                        <StatusBadge
                          label={item.isAvailable ? 'Available' : 'Unavailable'}
                          tone={item.isAvailable ? 'forest' : 'neutral'}
                        />
                      </Button>
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <Button size="sm" variant="outline" onClick={() => openEditItem(item)}>
                          Edit
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label={`Delete ${item.name}`}
                          onClick={() => setDeletingItem(item)}
                        >
                          <Trash2 className="h-4 w-4 text-crimson" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <Modal
        open={categoryModalOpen}
        onClose={() => setCategoryModalOpen(false)}
        title={editingCategory ? `Edit Category: ${editingCategory.name}` : 'Add Category'}
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleSaveCategory} className="space-y-4">
          <Input
            label="Category Name"
            required
            value={catName}
            onChange={(e) => setCatName(e.target.value)}
            placeholder="e.g. Starters"
          />
          <Textarea
            label="Description (optional)"
            rows={2}
            value={catDescription}
            onChange={(e) => setCatDescription(e.target.value)}
          />
          <Input
            label="Display Order"
            type="number"
            min={0}
            value={catDisplayOrder}
            onChange={(e) => setCatDisplayOrder(e.target.value)}
          />
          <label className="flex items-center gap-2 text-sm text-charcoal">
            <input
              type="checkbox"
              checked={catIsActive}
              onChange={(e) => setCatIsActive(e.target.checked)}
              className="h-4 w-4 accent-terracotta"
            />
            Category is active
          </label>

          {catFormError ? (
            <p role="alert" className="text-xs font-medium text-crimson">
              {catFormError}
            </p>
          ) : null}

          <div className="flex justify-end gap-3 pt-2">
            <Button variant="outline" onClick={() => setCategoryModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" isLoading={savingCategory}>
              {editingCategory ? 'Save Category' : 'Create Category'}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={itemModalOpen}
        onClose={() => setItemModalOpen(false)}
        title={editingItem ? `Edit Item: ${editingItem.name}` : 'Add Menu Item'}
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handleSaveItem} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="item-category" className="block text-sm font-medium text-charcoal">
              Category
            </label>
            <select
              id="item-category"
              required
              value={itemCategoryId}
              onChange={(e) => setItemCategoryId(e.target.value)}
              className="w-full rounded-lg border border-warm-border bg-card px-3.5 py-2 text-sm text-charcoal"
            >
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>
          </div>

          <Input
            label="Item Name"
            required
            value={itemName}
            onChange={(e) => setItemName(e.target.value)}
            placeholder="e.g. Paneer Tikka"
          />

          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label={`Price (${currency})`}
              type="number"
              step="0.01"
              min="0"
              required
              value={itemPrice}
              onChange={(e) => setItemPrice(e.target.value)}
            />
            <Input
              label="Prep Time (minutes, optional)"
              type="number"
              min="0"
              value={itemPrepMins}
              onChange={(e) => setItemPrepMins(e.target.value)}
            />
          </div>

          <Textarea
            label="Description (optional)"
            rows={2}
            value={itemDescription}
            onChange={(e) => setItemDescription(e.target.value)}
          />

          <div className="space-y-2">
            <div className="flex items-end gap-3">
              <MenuItemImage
                src={itemImageUrl.trim() || null}
                alt={itemName.trim() || 'Menu item preview'}
                variant="thumb"
              />
              <div className="min-w-0 flex-1">
                <Input
                  label="Image URL (optional)"
                  type="text"
                  placeholder="/images/menu/... or https://..."
                  value={itemImageUrl}
                  onChange={(e) => setItemImageUrl(e.target.value)}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-warm-border bg-card px-3 py-1.5 text-xs font-medium text-charcoal hover:bg-muted-surface">
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{uploadingImage ? 'Uploading...' : 'Upload Image'}</span>
                <input
                  type="file"
                  accept="image/webp,image/jpeg,image/png"
                  disabled={uploadingImage}
                  onChange={(e) => void handleUploadItemImage(e)}
                  className="sr-only"
                />
              </label>

              {itemImageUrl.trim() ? (
                <Button type="button" size="sm" variant="ghost" onClick={() => setItemImageUrl('')}>
                  Clear Image
                </Button>
              ) : null}
            </div>
          </div>

          <div className="flex flex-wrap gap-6">
            <label className="flex items-center gap-2 text-sm text-charcoal">
              <input
                type="checkbox"
                checked={itemIsVeg}
                onChange={(e) => setItemIsVeg(e.target.checked)}
                className="h-4 w-4 accent-terracotta"
              />
              Vegetarian
            </label>
            <label className="flex items-center gap-2 text-sm text-charcoal">
              <input
                type="checkbox"
                checked={itemIsAvailable}
                onChange={(e) => setItemIsAvailable(e.target.checked)}
                className="h-4 w-4 accent-terracotta"
              />
              Available for ordering
            </label>
          </div>

          {itemFormError ? (
            <p role="alert" className="text-xs font-medium text-crimson">
              {itemFormError}
            </p>
          ) : null}

          <div className="flex justify-end gap-3 pt-2">
            <Button variant="outline" onClick={() => setItemModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" isLoading={savingItem}>
              {editingItem ? 'Save Item' : 'Create Item'}
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deletingCategory)}
        onClose={() => setDeletingCategory(null)}
        onConfirm={() => void handleConfirmDeleteCategory()}
        title={deletingCategory ? `Delete "${deletingCategory.name}"?` : 'Delete Category'}
        message="Categories containing menu items cannot be deleted. Empty categories will be permanently removed."
        confirmLabel="Delete Category"
        isLoading={savingCategory}
      />

      <ConfirmDialog
        open={Boolean(deletingItem)}
        onClose={() => setDeletingItem(null)}
        onConfirm={() => void handleConfirmDeleteItem()}
        title={deletingItem ? `Delete "${deletingItem.name}"?` : 'Delete Menu Item'}
        message="Menu items referenced by historical orders cannot be deleted; mark them unavailable instead."
        confirmLabel="Delete Item"
        isLoading={savingItem}
      />
    </div>
  );
}
