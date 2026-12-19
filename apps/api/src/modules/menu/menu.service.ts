import { Prisma } from '@prisma/client';
import type { MenuCategoryDto, MenuItemDto } from '@restaurant-saas/shared';
import { prisma } from '../../config/prisma.js';
import { AppError } from '../../utils/appError.js';
import { toMenuCategoryDto, toMenuItemDto } from '../../utils/mappers.js';
import { isPrismaKnownError } from '../../utils/prismaErrors.js';
import type {
  CreateCategoryBodyInput,
  CreateItemBodyInput,
  UpdateCategoryBodyInput,
  UpdateItemBodyInput,
} from './menu.schema.js';

async function assertCategoryOwnership(restaurantId: string, categoryId: string): Promise<void> {
  const category = await prisma.menuCategory.findFirst({
    where: { id: categoryId, restaurantId },
    select: { id: true },
  });

  if (!category) {
    throw new AppError('Menu category not found for this restaurant', 404, 'CATEGORY_NOT_FOUND');
  }
}

async function assertMenuItemOwnership(restaurantId: string, itemId: string): Promise<void> {
  const item = await prisma.menuItem.findFirst({
    where: { id: itemId, restaurantId },
    select: { id: true },
  });

  if (!item) {
    throw new AppError('Menu item not found for this restaurant', 404, 'MENU_ITEM_NOT_FOUND');
  }
}

export async function listMenuCategories(
  restaurantId: string,
  includeInactive = false,
): Promise<MenuCategoryDto[]> {
  const categories = await prisma.menuCategory.findMany({
    where: {
      restaurantId,
      ...(includeInactive ? {} : { isActive: true }),
    },
    orderBy: [{ displayOrder: 'asc' }, { name: 'asc' }],
  });

  return categories.map(toMenuCategoryDto);
}

export async function createMenuCategory(
  restaurantId: string,
  input: CreateCategoryBodyInput,
): Promise<MenuCategoryDto> {
  try {
    const created = await prisma.menuCategory.create({
      data: {
        restaurantId,
        name: input.name,
        description: input.description ?? null,
        displayOrder: input.displayOrder ?? 0,
        isActive: input.isActive ?? true,
      },
    });
    return toMenuCategoryDto(created);
  } catch (error) {
    if (isPrismaKnownError(error, 'P2002')) {
      throw new AppError(
        'A menu category with this name already exists in your restaurant',
        409,
        'DUPLICATE_CATEGORY',
      );
    }
    throw error;
  }
}

export async function updateMenuCategory(
  restaurantId: string,
  categoryId: string,
  input: UpdateCategoryBodyInput,
): Promise<MenuCategoryDto> {
  await assertCategoryOwnership(restaurantId, categoryId);

  try {
    const updated = await prisma.menuCategory.update({
      where: {
        restaurantId_id: {
          restaurantId,
          id: categoryId,
        },
      },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.displayOrder !== undefined ? { displayOrder: input.displayOrder } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      },
    });
    return toMenuCategoryDto(updated);
  } catch (error) {
    if (isPrismaKnownError(error, 'P2002')) {
      throw new AppError(
        'A menu category with this name already exists in your restaurant',
        409,
        'DUPLICATE_CATEGORY',
      );
    }
    throw error;
  }
}

export async function deleteMenuCategory(restaurantId: string, categoryId: string): Promise<void> {
  await assertCategoryOwnership(restaurantId, categoryId);

  try {
    await prisma.menuCategory.delete({
      where: {
        restaurantId_id: {
          restaurantId,
          id: categoryId,
        },
      },
    });
  } catch (error) {
    if (isPrismaKnownError(error, 'P2003')) {
      throw new AppError(
        'Cannot delete a category that still contains menu items',
        409,
        'CATEGORY_IN_USE',
      );
    }
    throw error;
  }
}

export async function listMenuItems(
  restaurantId: string,
  filters: { categoryId?: string; availableOnly?: boolean },
): Promise<MenuItemDto[]> {
  if (filters.categoryId) {
    await assertCategoryOwnership(restaurantId, filters.categoryId);
  }

  const items = await prisma.menuItem.findMany({
    where: {
      restaurantId,
      ...(filters.categoryId ? { categoryId: filters.categoryId } : {}),
      ...(filters.availableOnly ? { isAvailable: true } : {}),
    },
    orderBy: [{ name: 'asc' }],
  });

  return items.map(toMenuItemDto);
}

export async function getMenuItemById(restaurantId: string, itemId: string): Promise<MenuItemDto> {
  const item = await prisma.menuItem.findFirst({
    where: { id: itemId, restaurantId },
  });

  if (!item) {
    throw new AppError('Menu item not found for this restaurant', 404, 'MENU_ITEM_NOT_FOUND');
  }

  return toMenuItemDto(item);
}

export async function createMenuItem(
  restaurantId: string,
  input: CreateItemBodyInput,
): Promise<MenuItemDto> {
  await assertCategoryOwnership(restaurantId, input.categoryId);

  try {
    const created = await prisma.menuItem.create({
      data: {
        restaurantId,
        categoryId: input.categoryId,
        name: input.name,
        description: input.description ?? null,
        price: new Prisma.Decimal(input.price),
        imageUrl: input.imageUrl ?? null,
        isAvailable: input.isAvailable ?? true,
        isVegetarian: input.isVegetarian ?? false,
        preparationTimeMinutes: input.preparationTimeMinutes ?? null,
      },
    });
    return toMenuItemDto(created);
  } catch (error) {
    if (isPrismaKnownError(error, 'P2002')) {
      throw new AppError(
        'A menu item with this name already exists in your restaurant',
        409,
        'DUPLICATE_MENU_ITEM',
      );
    }
    throw error;
  }
}

export async function updateMenuItem(
  restaurantId: string,
  itemId: string,
  input: UpdateItemBodyInput,
): Promise<MenuItemDto> {
  await assertMenuItemOwnership(restaurantId, itemId);

  if (input.categoryId !== undefined) {
    await assertCategoryOwnership(restaurantId, input.categoryId);
  }

  try {
    const updated = await prisma.menuItem.update({
      where: {
        restaurantId_id: {
          restaurantId,
          id: itemId,
        },
      },
      data: {
        ...(input.categoryId !== undefined ? { categoryId: input.categoryId } : {}),
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.price !== undefined ? { price: new Prisma.Decimal(input.price) } : {}),
        ...(input.imageUrl !== undefined ? { imageUrl: input.imageUrl } : {}),
        ...(input.isAvailable !== undefined ? { isAvailable: input.isAvailable } : {}),
        ...(input.isVegetarian !== undefined ? { isVegetarian: input.isVegetarian } : {}),
        ...(input.preparationTimeMinutes !== undefined
          ? { preparationTimeMinutes: input.preparationTimeMinutes }
          : {}),
      },
    });
    return toMenuItemDto(updated);
  } catch (error) {
    if (isPrismaKnownError(error, 'P2002')) {
      throw new AppError(
        'A menu item with this name already exists in your restaurant',
        409,
        'DUPLICATE_MENU_ITEM',
      );
    }
    throw error;
  }
}

export async function updateMenuItemAvailability(
  restaurantId: string,
  itemId: string,
  isAvailable: boolean,
): Promise<MenuItemDto> {
  await assertMenuItemOwnership(restaurantId, itemId);

  const updated = await prisma.menuItem.update({
    where: {
      restaurantId_id: {
        restaurantId,
        id: itemId,
      },
    },
    data: { isAvailable },
  });

  return toMenuItemDto(updated);
}

export async function deleteMenuItem(restaurantId: string, itemId: string): Promise<void> {
  await assertMenuItemOwnership(restaurantId, itemId);

  try {
    await prisma.menuItem.delete({
      where: {
        restaurantId_id: {
          restaurantId,
          id: itemId,
        },
      },
    });
  } catch (error) {
    if (isPrismaKnownError(error, 'P2003')) {
      throw new AppError(
        'Cannot delete a menu item referenced by existing orders; mark it unavailable instead',
        409,
        'MENU_ITEM_IN_USE',
      );
    }
    throw error;
  }
}
