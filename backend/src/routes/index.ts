import crypto from "crypto";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { Router, type Request, type Response, type NextFunction, type RequestHandler } from "express";
import { z, type ZodTypeAny } from "zod";
import { env, pingDB, pingRedis, logger } from "../config";
import { CartItemModel, OrderModel, ProductModel, RefreshTokenModel, UserModel, type IUser, type UserRole } from "../models";

class AppError extends Error {
  constructor(message: string, public statusCode = 500) { super(message); }
}
const ah = (fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>): RequestHandler =>
  (req, res, next) => { Promise.resolve(fn(req, res, next)).catch(next); };

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express { interface Request { user?: { id: string; email: string; name: string; role: UserRole }; } }
}

const hash = (s: string) => crypto.createHash("sha256").update(s).digest("hex");
const COOKIE = "sc_refresh_token";
async function issue(user: IUser, res: Response) {
  const jti = crypto.randomUUID();
  const accessToken = jwt.sign({ sub: user.id, email: user.email, name: user.name, role: user.role, type: "access" }, env.JWT_ACCESS_SECRET, { expiresIn: "15m" });
  const refreshToken = jwt.sign({ sub: user.id, jti, type: "refresh" }, env.JWT_REFRESH_SECRET, { expiresIn: "7d" });
  const expires = new Date(Date.now() + 7 * 86400 * 1000);
  await RefreshTokenModel.create({ userId: user._id, jti, tokenHash: hash(refreshToken), expiresAt: expires });
  const sameSite = (process.env.COOKIE_SAMESITE as "lax" | "none" | "strict") || "lax";
  res.cookie(COOKIE, refreshToken, { httpOnly: true, sameSite, secure: sameSite === "none" || env.COOKIE_SECURE, path: "/api/auth", expires });
  return { accessToken, user: user.toPublicJSON() };
}

export const validate = (s: { body?: ZodTypeAny; params?: ZodTypeAny }) => (req: Request, _res: Response, next: NextFunction) => {
  if (s.body) {
    const r = s.body.safeParse(req.body);
    if (!r.success) return next(new AppError("Validation failed", 400));
    req.body = r.data;
  }
  if (s.params) {
    const r = s.params.safeParse(req.params);
    if (!r.success) return next(new AppError("Invalid ID", 400));
    req.params = r.data;
  }
  next();
};

export const authenticate: RequestHandler = ah(async (req, _res, next) => {
  const h = req.headers.authorization;
  if (!h?.startsWith("Bearer ")) throw new AppError("Missing Bearer token", 401);
  const decoded = jwt.verify(h.slice(7), env.JWT_ACCESS_SECRET) as { sub: string; email: string; name: string; role: UserRole; type: string };
  if (decoded.type !== "access") throw new AppError("Invalid token", 401);
  req.user = { id: decoded.sub, email: decoded.email, name: decoded.name, role: decoded.role };
  next();
});

export const adminOnly: RequestHandler = (req, _res, next) =>
  req.user?.role === "admin" ? next() : next(new AppError("Admin access required", 403));

export const errorHandler = (err: Error, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof AppError) { res.status(err.statusCode).json({ success: false, message: err.message }); return; }
  if (err.name === "JsonWebTokenError" || err.name === "TokenExpiredError") { res.status(401).json({ success: false, message: "Invalid or expired token" }); return; }
  if ((err as { code?: number }).code === 11000) { res.status(409).json({ success: false, message: "Duplicate record" }); return; }
  logger.error({ err }, "Unhandled error");
  res.status(500).json({ success: false, message: "Internal server error" });
};

const apiRouter = Router();
/**
 * @swagger
 * /health:
 *   get:
 *     summary: Active health check (MongoDB + Redis)
 */
apiRouter.get("/health", ah(async (_req, res) => {
  const [db, redis] = await Promise.all([pingDB(), pingRedis()]);
  res.status(db === "up" ? 200 : 503).json({ status: db === "up" ? "ok" : "error", db, redis, uptime: Math.floor(process.uptime()) });
}));

const signupSchema = z.object({ name: z.string().min(2), email: z.string().email().transform((v) => v.toLowerCase()), password: z.string().min(6) });
const loginSchema = z.object({ email: z.string().email().transform((v) => v.toLowerCase()), password: z.string().min(1) });
const idSchema = z.object({ id: z.string().regex(/^[0-9a-fA-F]{24}$/) });
const productSchema = z.object({ sku: z.string().min(2), title: z.string().min(2), category: z.string().min(2), description: z.string().default(""), price: z.coerce.number().positive(), compareAtPrice: z.coerce.number().positive().nullable().optional(), stock: z.coerce.number().int().min(0), isFlashSale: z.boolean().default(false), accentColor: z.string().default("#6366f1") });

apiRouter.post("/auth/signup", validate({ body: signupSchema }), ah(async (req, res) => {
  if (await UserModel.findOne({ email: req.body.email })) throw new AppError("Email already registered", 409);
  const user = await UserModel.create({ ...req.body, passwordHash: await bcrypt.hash(req.body.password, 12), role: "customer" });
  res.status(201).json({ success: true, data: await issue(user, res) });
}));
apiRouter.post("/auth/login", validate({ body: loginSchema }), ah(async (req, res) => {
  const user = await UserModel.findOne({ email: req.body.email });
  if (!user || !(await bcrypt.compare(req.body.password, user.passwordHash))) throw new AppError("Invalid credentials", 401);
  res.json({ success: true, data: await issue(user, res) });
}));
apiRouter.post("/auth/refresh", ah(async (req, res) => {
  const raw = req.cookies?.[COOKIE] as string | undefined;
  if (!raw) throw new AppError("Missing refresh token", 401);
  const p = jwt.verify(raw, env.JWT_REFRESH_SECRET) as { sub: string; jti: string; type: string };
  const stored = await RefreshTokenModel.findOne({ jti: p.jti });
  if (!stored || stored.revokedAt || stored.tokenHash !== hash(raw)) throw new AppError("Invalid refresh token", 401);
  const user = await UserModel.findById(p.sub);
  if (!user) throw new AppError("User missing", 401);
  stored.revokedAt = new Date(); await stored.save();
  res.json({ success: true, data: await issue(user, res) });
}));
apiRouter.post("/auth/logout", ah(async (req, res) => {
  const raw = req.cookies?.[COOKIE] as string | undefined;
  if (raw) { try { const p = jwt.verify(raw, env.JWT_REFRESH_SECRET) as { jti: string }; await RefreshTokenModel.updateOne({ jti: p.jti }, { $set: { revokedAt: new Date() } }); } catch { /* ignore */ } }
  res.clearCookie(COOKIE, { path: "/api/auth" });
  res.json({ success: true, message: "Signed out" });
}));

/**
 * @swagger
 * /products:
 *   get:
 *     summary: Browse catalog with category, search, and flash-sale filter
 */
apiRouter.get("/products", ah(async (req, res) => {
  const filter: Record<string, unknown> = {};
  if (req.query.category) filter.category = String(req.query.category);
  if (req.query.flashSale === "true") filter.isFlashSale = true;
  if (req.query.search) filter.$or = [{ title: { $regex: String(req.query.search), $options: "i" } }, { sku: { $regex: String(req.query.search), $options: "i" } }];
  const products = await ProductModel.find(filter).sort({ isFlashSale: -1, createdAt: -1 });
  res.json({ success: true, data: products.map((p) => ({ ...p.toObject(), id: p.id as string })) });
}));
apiRouter.post("/products", authenticate, adminOnly, validate({ body: productSchema }), ah(async (req, res) => {
  const p = await ProductModel.create(req.body);
  res.status(201).json({ success: true, data: { ...p.toObject(), id: p.id as string } });
}));
apiRouter.patch("/products/:id/stock", authenticate, adminOnly, validate({ params: idSchema, body: z.object({ stock: z.coerce.number().int().min(0) }) }), ah(async (req, res) => {
  const p = await ProductModel.findByIdAndUpdate(req.params.id, { $set: { stock: req.body.stock } }, { new: true });
  if (!p) throw new AppError("Product not found", 404);
  res.json({ success: true, data: { ...p.toObject(), id: p.id as string } });
}));

// Cart
apiRouter.get("/cart", authenticate, ah(async (req, res) => {
  const items = await CartItemModel.find({ userId: req.user!.id }).populate("productId");
  res.json({ success: true, data: items.filter((i) => i.productId).map((i) => ({ id: i.id as string, quantity: i.quantity, product: { ...(i.productId as unknown as { toObject: () => Record<string, unknown>; id: string }).toObject(), id: (i.productId as unknown as { id: string }).id } })) });
}));
apiRouter.put("/cart", authenticate, validate({ body: z.object({ productId: z.string().regex(/^[0-9a-fA-F]{24}$/), quantity: z.coerce.number().int().min(1).max(20) }) }), ah(async (req, res) => {
  const product = await ProductModel.findById(req.body.productId);
  if (!product) throw new AppError("Product not found", 404);
  if (product.stock < req.body.quantity) throw new AppError(`Only ${product.stock} left in stock`, 400);
  const item = await CartItemModel.findOneAndUpdate(
    { userId: req.user!.id, productId: req.body.productId },
    { $set: { quantity: req.body.quantity } },
    { upsert: true, new: true }
  );
  res.json({ success: true, data: { id: item.id as string, quantity: item.quantity } });
}));
apiRouter.delete("/cart/:id", authenticate, validate({ params: idSchema }), ah(async (req, res) => {
  await CartItemModel.deleteOne({ _id: req.params.id, userId: req.user!.id });
  res.json({ success: true, message: "Removed" });
}));

// Atomic flash-sale checkout with compensation rollback
apiRouter.post("/orders/checkout", authenticate, validate({ body: z.object({ idempotencyKey: z.string().min(4).max(120).optional() }) }), ah(async (req, res) => {
  if (req.body.idempotencyKey) {
    const existing = await OrderModel.findOne({ idempotencyKey: req.body.idempotencyKey });
    if (existing) { res.json({ success: true, data: { deduplicated: true, order: { ...existing.toObject(), id: existing.id as string } } }); return; }
  }
  const cartItems = await CartItemModel.find({ userId: req.user!.id });
  if (!cartItems.length) throw new AppError("Cart is empty", 400);

  const decremented: Array<{ productId: string; quantity: number }> = [];
  const lineItems: Array<{ productId: unknown; sku: string; title: string; unitPrice: number; quantity: number; lineTotal: number }> = [];
  let totalAmount = 0;

  try {
    for (const ci of cartItems) {
      const updated = await ProductModel.findOneAndUpdate(
        { _id: ci.productId, stock: { $gte: ci.quantity } },
        { $inc: { stock: -ci.quantity } },
        { new: true }
      );
      if (!updated) throw new AppError("Insufficient stock for one or more items (sold out during flash sale)", 409);
      decremented.push({ productId: updated.id as string, quantity: ci.quantity });
      const lineTotal = Number((updated.price * ci.quantity).toFixed(2));
      totalAmount += lineTotal;
      lineItems.push({ productId: updated._id, sku: updated.sku, title: updated.title, unitPrice: updated.price, quantity: ci.quantity, lineTotal });
    }
  } catch (err) {
    // Rollback previously decremented stock
    for (const d of decremented) {
      await ProductModel.findByIdAndUpdate(d.productId, { $inc: { stock: d.quantity } });
    }
    throw err;
  }

  const order = await OrderModel.create({
    orderNumber: `SC-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`,
    userId: req.user!.id,
    items: lineItems,
    totalAmount: Number(totalAmount.toFixed(2)),
    status: "paid",
    idempotencyKey: req.body.idempotencyKey || null,
  });
  await CartItemModel.deleteMany({ userId: req.user!.id });
  res.status(201).json({ success: true, data: { deduplicated: false, order: { ...order.toObject(), id: order.id as string } } });
}));

apiRouter.get("/orders", authenticate, ah(async (req, res) => {
  const filter = req.user!.role === "admin" ? {} : { userId: req.user!.id };
  const orders = await OrderModel.find(filter).sort({ createdAt: -1 });
  res.json({ success: true, data: orders.map((o) => ({ ...o.toObject(), id: o.id as string })) });
}));

export default apiRouter;
