import mongoose, { Schema, type Document, type Types } from "mongoose";

export type UserRole = "customer" | "admin";

export interface IUser extends Document {
  name: string;
  email: string;
  passwordHash: string;
  role: UserRole;
  toPublicJSON(): { id: string; name: string; email: string; role: UserRole };
}
const userSchema = new Schema<IUser>({
  name: { type: String, required: true, trim: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  passwordHash: { type: String, required: true },
  role: { type: String, enum: ["customer", "admin"], default: "customer" },
}, { timestamps: true });
userSchema.methods.toPublicJSON = function (this: IUser) {
  return { id: this.id as string, name: this.name, email: this.email, role: this.role };
};

export interface IRefreshToken extends Document { userId: Types.ObjectId; jti: string; tokenHash: string; expiresAt: Date; revokedAt: Date | null; }
const refreshSchema = new Schema<IRefreshToken>({
  userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  jti: { type: String, required: true, unique: true },
  tokenHash: { type: String, required: true },
  expiresAt: { type: Date, required: true, index: { expires: 0 } },
  revokedAt: { type: Date, default: null },
}, { timestamps: true });

export interface IProduct extends Document {
  sku: string;
  title: string;
  category: string;
  description: string;
  price: number;
  compareAtPrice: number | null;
  stock: number;
  isFlashSale: boolean;
  rating: number;
  accentColor: string;
}
const productSchema = new Schema<IProduct>({
  sku: { type: String, required: true, unique: true, uppercase: true },
  title: { type: String, required: true, trim: true },
  category: { type: String, required: true, index: true },
  description: { type: String, default: "" },
  price: { type: Number, required: true, min: 0.01 },
  compareAtPrice: { type: Number, default: null },
  stock: { type: Number, required: true, min: 0 },
  isFlashSale: { type: Boolean, default: false, index: true },
  rating: { type: Number, default: 4.5, min: 0, max: 5 },
  accentColor: { type: String, default: "#6366f1" },
}, { timestamps: true });

export interface ICartItem extends Document { userId: Types.ObjectId; productId: Types.ObjectId; quantity: number; }
const cartSchema = new Schema<ICartItem>({
  userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  productId: { type: Schema.Types.ObjectId, ref: "Product", required: true },
  quantity: { type: Number, required: true, min: 1, max: 50 },
}, { timestamps: true });
cartSchema.index({ userId: 1, productId: 1 }, { unique: true });

export interface IOrder extends Document {
  orderNumber: string;
  userId: Types.ObjectId;
  items: Array<{ productId: Types.ObjectId; sku: string; title: string; unitPrice: number; quantity: number; lineTotal: number }>;
  totalAmount: number;
  status: "placed" | "paid" | "shipped" | "delivered" | "cancelled";
  idempotencyKey: string | null;
  createdAt: Date;
}
const orderSchema = new Schema<IOrder>({
  orderNumber: { type: String, required: true, unique: true },
  userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  items: [{
    productId: { type: Schema.Types.ObjectId, ref: "Product", required: true },
    sku: String, title: String, unitPrice: Number, quantity: Number, lineTotal: Number,
  }],
  totalAmount: { type: Number, required: true },
  status: { type: String, enum: ["placed", "paid", "shipped", "delivered", "cancelled"], default: "paid" },
  idempotencyKey: { type: String, default: null },
}, { timestamps: true });
orderSchema.index({ idempotencyKey: 1 }, { unique: true, partialFilterExpression: { idempotencyKey: { $type: "string" } } });

export const UserModel = mongoose.model<IUser>("User", userSchema);
export const RefreshTokenModel = mongoose.model<IRefreshToken>("RefreshToken", refreshSchema);
export const ProductModel = mongoose.model<IProduct>("Product", productSchema);
export const CartItemModel = mongoose.model<ICartItem>("CartItem", cartSchema);
export const OrderModel = mongoose.model<IOrder>("Order", orderSchema);
