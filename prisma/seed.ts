import crypto from 'node:crypto';
import { Prisma, PrismaClient, StaffRole } from '@prisma/client';

const prisma = new PrismaClient();

/**
 * Development-only seed password for sample staff accounts.
 * Documented in README.md; never use in production.
 */
const DEV_STAFF_PASSWORD = 'DevPassword123!';

function hashPassword(plainText: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derivedKey = crypto.scryptSync(plainText, salt, 64).toString('hex');
  return `${salt}:${derivedKey}`;
}

function generateQrToken(): string {
  return crypto.randomBytes(24).toString('hex');
}

interface SeedRestaurantInput {
  name: string;
  slug: string;
  description: string;
  address: string;
  phone: string;
  email: string;
  currency: string;
  settings: {
    allowPayAtCounter: boolean;
    allowCashAtTable: boolean;
    allowUpi: boolean;
    upiId: string | null;
    upiPayeeName: string | null;
    taxEnabled: boolean;
    taxPercentage: string | null;
    serviceChargeEnabled: boolean;
    serviceChargePercentage: string | null;
  };
  tables: Array<{ tableNumber: string; capacity: number }>;
  staff: Array<{ name: string; email: string; role: StaffRole }>;
  categories: Array<{
    name: string;
    description: string;
    displayOrder: number;
    items: Array<{
      name: string;
      description: string;
      price: string;
      imageUrl?: string | null;
      isVegetarian: boolean;
      preparationTimeMinutes: number;
      isAvailable?: boolean;
    }>;
  }>;
}

const SAMPLE_RESTAURANTS: SeedRestaurantInput[] = [
  {
    name: 'Bistro Gusto',
    slug: 'bistro-gusto',
    description: 'Contemporary North Indian & cafe kitchen with fresh seasonal ingredients.',
    address: '42 Residency Road, Bengaluru, Karnataka 560025',
    phone: '+91-80-4123-9801',
    email: 'hello@bistrogusto.example.com',
    currency: 'INR',
    settings: {
      allowPayAtCounter: true,
      allowCashAtTable: true,
      allowUpi: true,
      upiId: 'bistrogusto@okaxis',
      upiPayeeName: 'Bistro Gusto Hospitality',
      taxEnabled: true,
      taxPercentage: '5.00',
      serviceChargeEnabled: false,
      serviceChargePercentage: null,
    },
    tables: [
      { tableNumber: '01', capacity: 2 },
      { tableNumber: '02', capacity: 4 },
      { tableNumber: '03', capacity: 4 },
      { tableNumber: '04', capacity: 6 },
      { tableNumber: '05', capacity: 2 },
    ],
    staff: [
      { name: 'Aarav Mehta', email: 'owner@bistrogusto.example.com', role: StaffRole.OWNER },
      { name: 'Priya Nair', email: 'admin@bistrogusto.example.com', role: StaffRole.ADMIN },
      { name: 'Rohan Verma', email: 'kitchen@bistrogusto.example.com', role: StaffRole.KITCHEN },
      { name: 'Karan Singh', email: 'waiter@bistrogusto.example.com', role: StaffRole.WAITER },
    ],
    categories: [
      {
        name: 'Starters',
        description: 'Charcoal-grilled and spiced small plates',
        displayOrder: 1,
        items: [
          {
            name: 'Paneer Tikka',
            description:
              'Cottage cheese cubes marinated in hung curd and aromatic tandoori spices.',
            price: '280.00',
            imageUrl: '/images/menu/bistro-gusto/paneer-tikka.webp',
            isVegetarian: true,
            preparationTimeMinutes: 15,
          },
          {
            name: 'Chicken Tikka',
            description: 'Boneless chicken roasted in a clay oven with smoky spice rub.',
            price: '340.00',
            imageUrl: '/images/menu/bistro-gusto/chicken-tikka.webp',
            isVegetarian: false,
            preparationTimeMinutes: 18,
          },
        ],
      },
      {
        name: 'Main Course',
        description: 'Signature curries, biryanis, and comforting lentils',
        displayOrder: 2,
        items: [
          {
            name: 'Paneer Butter Masala',
            description: 'Soft paneer simmered in rich tomato-cashew makhani gravy.',
            price: '360.00',
            imageUrl: '/images/menu/bistro-gusto/paneer-butter-masala.webp',
            isVegetarian: true,
            preparationTimeMinutes: 20,
          },
          {
            name: 'Chicken Biryani',
            description: 'Slow-cooked basmati rice layered with spiced chicken, saffron, and mint.',
            price: '420.00',
            imageUrl: '/images/menu/bistro-gusto/chicken-biryani.webp',
            isVegetarian: false,
            preparationTimeMinutes: 25,
          },
          {
            name: 'Dal Tadka',
            description: 'Yellow lentils tempered with ghee, cumin, garlic, and dried red chilies.',
            price: '240.00',
            imageUrl: '/images/menu/bistro-gusto/dal-tadka.webp',
            isVegetarian: true,
            preparationTimeMinutes: 15,
          },
        ],
      },
      {
        name: 'Beverages',
        description: 'House-crafted coolers, coffees, and traditional chai',
        displayOrder: 3,
        items: [
          {
            name: 'Fresh Lime Soda',
            description: 'Chilled sparkling lime cooler served sweet, salted, or mixed.',
            price: '110.00',
            imageUrl: '/images/menu/bistro-gusto/fresh-lime-soda.webp',
            isVegetarian: true,
            preparationTimeMinutes: 5,
          },
          {
            name: 'Cold Coffee',
            description: 'Blended espresso with chilled milk and dark cocoa.',
            price: '160.00',
            imageUrl: '/images/menu/bistro-gusto/cold-coffee.webp',
            isVegetarian: true,
            preparationTimeMinutes: 7,
          },
          {
            name: 'Masala Chai',
            description: 'Assam tea brewed with crushed cardamom, ginger, and cinnamon.',
            price: '80.00',
            imageUrl: '/images/menu/bistro-gusto/masala-chai.webp',
            isVegetarian: true,
            preparationTimeMinutes: 6,
          },
        ],
      },
    ],
  },
  {
    name: 'Spice Villa',
    slug: 'spice-villa',
    description: 'Regional Indian dining room specializing in slow-cooked curries and kebabs.',
    address: '18 Jubilee Hills Road No. 36, Hyderabad, Telangana 500033',
    phone: '+91-40-2355-7710',
    email: 'contact@spicevilla.example.com',
    currency: 'INR',
    settings: {
      allowPayAtCounter: true,
      allowCashAtTable: true,
      allowUpi: false,
      upiId: null,
      upiPayeeName: null,
      taxEnabled: true,
      taxPercentage: '5.00',
      serviceChargeEnabled: true,
      serviceChargePercentage: '5.00',
    },
    tables: [
      { tableNumber: '01', capacity: 4 },
      { tableNumber: '02', capacity: 2 },
      { tableNumber: '03', capacity: 6 },
      { tableNumber: '04', capacity: 4 },
      { tableNumber: '05', capacity: 8 },
    ],
    staff: [
      { name: 'Vikram Reddy', email: 'owner@spicevilla.example.com', role: StaffRole.OWNER },
      { name: 'Sneha Kulkarni', email: 'admin@spicevilla.example.com', role: StaffRole.ADMIN },
      { name: 'Imran Khan', email: 'kitchen@spicevilla.example.com', role: StaffRole.KITCHEN },
      { name: 'Deepak Sharma', email: 'waiter@spicevilla.example.com', role: StaffRole.WAITER },
    ],
    categories: [
      {
        name: 'Appetizers',
        description: 'Crisp starters and charcoal kebabs',
        displayOrder: 1,
        items: [
          {
            name: 'Crispy Corn Pepper',
            description: 'Golden fried sweet corn tossed with cracked black pepper and scallions.',
            price: '210.00',
            imageUrl: '/images/menu/spice-villa/crispy-corn-pepper.webp',
            isVegetarian: true,
            preparationTimeMinutes: 12,
          },
          {
            name: 'Tandoori Mushroom',
            description: 'Button mushrooms stuffed with spiced cheese and roasted on skewers.',
            price: '260.00',
            imageUrl: '/images/menu/spice-villa/tandoori-mushroom.webp',
            isVegetarian: true,
            preparationTimeMinutes: 15,
          },
          {
            name: 'Mutton Seekh Kebab',
            description: 'Minced lamb skewers seasoned with fresh herbs and royal garam masala.',
            price: '410.00',
            imageUrl: '/images/menu/spice-villa/mutton-seekh-kebab.webp',
            isVegetarian: false,
            preparationTimeMinutes: 20,
          },
        ],
      },
      {
        name: 'Curries & Rice',
        description: 'Hearty mains crafted with regional spice blends',
        displayOrder: 2,
        items: [
          {
            name: 'Butter Chicken',
            description: 'Tandoori chicken simmered in velvety spiced tomato butter gravy.',
            price: '390.00',
            imageUrl: '/images/menu/spice-villa/butter-chicken.webp',
            isVegetarian: false,
            preparationTimeMinutes: 22,
          },
          {
            name: 'Hyderabadi Veg Dum Biryani',
            description:
              'Aromatic basmati rice sealed and steamed with seasonal vegetables and herbs.',
            price: '310.00',
            imageUrl: '/images/menu/spice-villa/hyderabadi-veg-dum-biryani.webp',
            isVegetarian: true,
            preparationTimeMinutes: 24,
          },
          {
            name: 'Palak Paneer',
            description: 'Fresh spinach puree cooked gently with garlic, cumin, and paneer.',
            price: '320.00',
            imageUrl: '/images/menu/spice-villa/palak-paneer.webp',
            isVegetarian: true,
            preparationTimeMinutes: 18,
          },
        ],
      },
      {
        name: 'Desserts & Drinks',
        description: 'Traditional Indian sweets and chilled yogurt coolers',
        displayOrder: 3,
        items: [
          {
            name: 'Gulab Jamun',
            description: 'Warm khoya dumplings soaked in saffron-cardamom sugar syrup.',
            price: '140.00',
            imageUrl: '/images/menu/spice-villa/gulab-jamun.webp',
            isVegetarian: true,
            preparationTimeMinutes: 8,
          },
          {
            name: 'Mango Lassi',
            description: 'Creamy Alphonso mango blended with chilled farm yogurt.',
            price: '150.00',
            imageUrl: '/images/menu/spice-villa/mango-lassi.webp',
            isVegetarian: true,
            preparationTimeMinutes: 5,
          },
          {
            name: 'Sweet Rose Falooda',
            description: 'Chilled rose milk layered with vermicelli, basil seeds, and ice cream.',
            price: '190.00',
            imageUrl: '/images/menu/spice-villa/sweet-rose-falooda.webp',
            isVegetarian: true,
            preparationTimeMinutes: 8,
          },
        ],
      },
    ],
  },
];

async function seedRestaurant(input: SeedRestaurantInput): Promise<void> {
  const restaurant = await prisma.restaurant.upsert({
    where: { slug: input.slug },
    update: {
      name: input.name,
      description: input.description,
      address: input.address,
      phone: input.phone,
      email: input.email,
      currency: input.currency,
      isActive: true,
    },
    create: {
      name: input.name,
      slug: input.slug,
      description: input.description,
      address: input.address,
      phone: input.phone,
      email: input.email,
      currency: input.currency,
      isActive: true,
    },
  });

  await prisma.restaurantSettings.upsert({
    where: { restaurantId: restaurant.id },
    update: {
      allowPayAtCounter: input.settings.allowPayAtCounter,
      allowCashAtTable: input.settings.allowCashAtTable,
      allowUpi: input.settings.allowUpi,
      upiId: input.settings.upiId,
      upiPayeeName: input.settings.upiPayeeName,
      taxEnabled: input.settings.taxEnabled,
      taxPercentage:
        input.settings.taxPercentage !== null
          ? new Prisma.Decimal(input.settings.taxPercentage)
          : null,
      serviceChargeEnabled: input.settings.serviceChargeEnabled,
      serviceChargePercentage:
        input.settings.serviceChargePercentage !== null
          ? new Prisma.Decimal(input.settings.serviceChargePercentage)
          : null,
    },
    create: {
      restaurantId: restaurant.id,
      allowPayAtCounter: input.settings.allowPayAtCounter,
      allowCashAtTable: input.settings.allowCashAtTable,
      allowUpi: input.settings.allowUpi,
      upiId: input.settings.upiId,
      upiPayeeName: input.settings.upiPayeeName,
      taxEnabled: input.settings.taxEnabled,
      taxPercentage:
        input.settings.taxPercentage !== null
          ? new Prisma.Decimal(input.settings.taxPercentage)
          : null,
      serviceChargeEnabled: input.settings.serviceChargeEnabled,
      serviceChargePercentage:
        input.settings.serviceChargePercentage !== null
          ? new Prisma.Decimal(input.settings.serviceChargePercentage)
          : null,
    },
  });

  for (const table of input.tables) {
    await prisma.table.upsert({
      where: {
        restaurantId_tableNumber: {
          restaurantId: restaurant.id,
          tableNumber: table.tableNumber,
        },
      },
      update: {
        capacity: table.capacity,
        isActive: true,
      },
      create: {
        restaurantId: restaurant.id,
        tableNumber: table.tableNumber,
        qrToken: generateQrToken(),
        capacity: table.capacity,
        isActive: true,
      },
    });
  }

  for (const member of input.staff) {
    await prisma.staff.upsert({
      where: {
        restaurantId_email: {
          restaurantId: restaurant.id,
          email: member.email,
        },
      },
      update: {
        name: member.name,
        role: member.role,
        isActive: true,
      },
      create: {
        restaurantId: restaurant.id,
        name: member.name,
        email: member.email,
        passwordHash: hashPassword(DEV_STAFF_PASSWORD),
        role: member.role,
        isActive: true,
      },
    });
  }

  for (const categoryInput of input.categories) {
    const category = await prisma.menuCategory.upsert({
      where: {
        restaurantId_name: {
          restaurantId: restaurant.id,
          name: categoryInput.name,
        },
      },
      update: {
        description: categoryInput.description,
        displayOrder: categoryInput.displayOrder,
        isActive: true,
      },
      create: {
        restaurantId: restaurant.id,
        name: categoryInput.name,
        description: categoryInput.description,
        displayOrder: categoryInput.displayOrder,
        isActive: true,
      },
    });

    for (const itemInput of categoryInput.items) {
      await prisma.menuItem.upsert({
        where: {
          restaurantId_name: {
            restaurantId: restaurant.id,
            name: itemInput.name,
          },
        },
        update: {
          categoryId: category.id,
          description: itemInput.description,
          price: new Prisma.Decimal(itemInput.price),
          imageUrl: itemInput.imageUrl ?? null,
          isVegetarian: itemInput.isVegetarian,
          preparationTimeMinutes: itemInput.preparationTimeMinutes,
          isAvailable: itemInput.isAvailable ?? true,
        },
        create: {
          restaurantId: restaurant.id,
          categoryId: category.id,
          name: itemInput.name,
          description: itemInput.description,
          price: new Prisma.Decimal(itemInput.price),
          imageUrl: itemInput.imageUrl ?? null,
          isVegetarian: itemInput.isVegetarian,
          preparationTimeMinutes: itemInput.preparationTimeMinutes,
          isAvailable: itemInput.isAvailable ?? true,
        },
      });
    }
  }
}

async function main(): Promise<void> {
  console.log('Seeding multi-tenant restaurant database...');

  for (const restaurant of SAMPLE_RESTAURANTS) {
    await seedRestaurant(restaurant);
    console.log(`Seeded restaurant: ${restaurant.name} (${restaurant.slug})`);
  }

  console.log('Database seeding completed successfully.');
}

main()
  .catch((error: unknown) => {
    console.error('Database seeding failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
