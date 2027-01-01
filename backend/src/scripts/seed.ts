import bcrypt from "bcrypt";
import { closeDB, connectDB, logger } from "../config";
import { ProductModel, UserModel } from "../models";

const PRODUCTS = [
  { sku: "SC-AUDIO-01", title: "Pulse ANC Studio Headphones", category: "Audio", description: "42h battery, hybrid active noise cancellation, USB-C lossless.", price: 149, compareAtPrice: 229, stock: 18, isFlashSale: true, rating: 4.8, accentColor: "#6366f1" },
  { sku: "SC-KEY-02", title: "KeyForge 75% Mechanical Keyboard", category: "Peripherals", description: "Hot-swappable tactile switches, aluminum frame, tri-mode wireless.", price: 119, compareAtPrice: 169, stock: 12, isFlashSale: true, rating: 4.9, accentColor: "#0ea5e9" },
  { sku: "SC-WATCH-03", title: "Orbit Titanium Smartwatch", category: "Wearables", description: "Dual-band GPS, AMOLED display, 10-day standby battery.", price: 249, compareAtPrice: 299, stock: 9, isFlashSale: true, rating: 4.7, accentColor: "#10b981" },
  { sku: "SC-DOCK-04", title: "ThunderDock Pro 14-in-1", category: "Accessories", description: "Dual 4K60 output, 100W PD pass-through, 2.5GbE Ethernet.", price: 189, compareAtPrice: null, stock: 34, isFlashSale: false, rating: 4.6, accentColor: "#f59e0b" },
  { sku: "SC-MIC-05", title: "StreamCast USB-C Condenser Mic", category: "Audio", description: "Studio cardioid capsule with built-in pop filter and mute touch ring.", price: 89, compareAtPrice: 119, stock: 25, isFlashSale: false, rating: 4.5, accentColor: "#ec4899" },
  { sku: "SC-SSD-06", title: "AeroNVMe Portable SSD 2TB", category: "Storage", description: "2,000 MB/s read/write, rugged IP65 anodized enclosure.", price: 159, compareAtPrice: 199, stock: 42, isFlashSale: false, rating: 4.8, accentColor: "#8b5cf6" },
  { sku: "SC-MOUSE-07", title: "GlidePro Ultralight Mouse", category: "Peripherals", description: "52g magnesium shell, 26K DPI sensor, 80h battery.", price: 79, compareAtPrice: null, stock: 30, isFlashSale: false, rating: 4.6, accentColor: "#14b8a6" },
  { sku: "SC-CHARGER-08", title: "GaN 140W Travel Charger", category: "Accessories", description: "3x USB-C + 1x USB-A compact gallium nitride power adapter.", price: 69, compareAtPrice: 89, stock: 60, isFlashSale: true, rating: 4.9, accentColor: "#f97316" },
];

async function seed() {
  await connectDB();
  const pwHash = await bcrypt.hash("Password123!", 12);
  for (const u of [
    { name: "Alex Shopper", email: "customer@scalecart.io", role: "customer" },
    { name: "Store Admin", email: "admin@scalecart.io", role: "admin" },
  ]) {
    await UserModel.findOneAndUpdate({ email: u.email }, { $setOnInsert: { ...u, passwordHash: pwHash } }, { upsert: true });
  }
  for (const p of PRODUCTS) {
    await ProductModel.findOneAndUpdate({ sku: p.sku }, { $setOnInsert: p }, { upsert: true });
  }
  logger.info("ScaleCart seed completed (idempotent)");
  await closeDB();
}
seed().then(() => process.exit(0)).catch((err) => { logger.fatal({ err }, "Seed failed"); process.exit(1); });
