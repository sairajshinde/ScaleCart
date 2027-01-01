import { useCallback, useEffect, useState } from "react";
import axios from "axios";
import { ShoppingBag, Zap, Search, Trash2, X, LogOut, Package, Sun, Moon, CheckCircle2 } from "lucide-react";

const API = import.meta.env.VITE_API_URL || "/api";
let token: string | null = null;
const api = axios.create({ baseURL: API, withCredentials: true });
api.interceptors.request.use((c) => {
  if (token && c.headers) c.headers.Authorization = `Bearer ${token}`;
  return c;
});

interface User { id: string; name: string; email: string; role: "customer" | "admin"; }
interface Product { id: string; sku: string; title: string; category: string; description: string; price: number; compareAtPrice: number | null; stock: number; isFlashSale: boolean; rating: number; accentColor: string; }
interface CartItem { id: string; quantity: number; product: Product; }
interface Order { id: string; orderNumber: string; totalAmount: number; status: string; createdAt: string; items: Array<{ sku: string; title: string; quantity: number; lineTotal: number }>; }

export function App() {
  const [dark, setDark] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [products, setProducts] = useState<Product[]>([]);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [category, setCategory] = useState("");
  const [search, setSearch] = useState("");
  const [flashOnly, setFlashOnly] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const [view, setView] = useState<"shop" | "orders">("shop");
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
  }, [dark]);

  const toast = (m: string) => {
    setNotice(m);
    setTimeout(() => setNotice(null), 3500);
  };

  const loadProducts = useCallback(async () => {
    const res = await api.get("/products", {
      params: {
        ...(category ? { category } : {}),
        ...(search.trim() ? { search: search.trim() } : {}),
        ...(flashOnly ? { flashSale: "true" } : {}),
      },
    });
    setProducts(res.data.data);
  }, [category, search, flashOnly]);

  const loadUserData = useCallback(async () => {
    if (!token) return;
    const [cRes, oRes] = await Promise.all([api.get("/cart"), api.get("/orders")]);
    setCart(cRes.data.data);
    setOrders(oRes.data.data);
  }, []);

  useEffect(() => { void loadProducts(); }, [loadProducts]);
  useEffect(() => { if (user) void loadUserData(); }, [user, loadUserData]);

  const signIn = async (em: string, pw: string) => {
    try {
      const res = await api.post("/auth/login", { email: em, password: pw });
      token = res.data.data.accessToken;
      setUser(res.data.data.user);
      toast(`Welcome, ${res.data.data.user.name}`);
    } catch {
      toast("Invalid credentials");
    }
  };

  const addToCart = async (p: Product) => {
    if (!user) { toast("Sign in to add items to cart"); return; }
    try {
      const existing = cart.find((c) => c.product.id === p.id);
      await api.put("/cart", { productId: p.id, quantity: (existing?.quantity ?? 0) + 1 });
      await loadUserData();
      toast(`Added ${p.title}`);
    } catch (e: unknown) {
      toast(axios.isAxiosError(e) ? (e.response?.data?.message || "Cannot add item") : "Cannot add item");
    }
  };

  const removeCartItem = async (id: string) => {
    await api.delete(`/cart/${id}`);
    await loadUserData();
  };

  const checkout = async () => {
    try {
      const idemKey = `chk-${user?.id}-${Date.now()}`;
      await api.post("/orders/checkout", { idempotencyKey: idemKey });
      toast("Order placed atomically — inventory reserved!");
      setCartOpen(false);
      setView("orders");
      await Promise.all([loadProducts(), loadUserData()]);
    } catch (e: unknown) {
      toast(axios.isAxiosError(e) ? (e.response?.data?.message || "Checkout failed") : "Checkout failed");
    }
  };

  const categories = Array.from(new Set(products.map((p) => p.category)));
  const cartTotal = cart.reduce((s, i) => s + i.product.price * i.quantity, 0);
  const cartCount = cart.reduce((s, i) => s + i.quantity, 0);

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950">
      <header className="sticky top-0 z-30 border-b border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-slate-900/85 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 cursor-pointer" onClick={() => setView("shop")}>
            <div className="h-9 w-9 rounded-xl bg-violet-600 text-white flex items-center justify-center"><Zap className="h-5 w-5" /></div>
            <span className="text-lg font-bold tracking-tight">ScaleCart</span>
          </div>

          <div className="flex items-center gap-2">
            <button onClick={() => setDark((d) => !d)} className="p-2 rounded-xl border border-slate-200 dark:border-slate-700" aria-label="Toggle theme">
              {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            {user ? (
              <>
                <button onClick={() => setView(view === "shop" ? "orders" : "shop")} className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium inline-flex items-center gap-1.5">
                  <Package className="h-4 w-4" /> {view === "shop" ? `Orders (${orders.length})` : "Catalog"}
                </button>
                <button onClick={() => setCartOpen(true)} className="px-3 py-1.5 rounded-xl bg-violet-600 text-white text-sm font-semibold inline-flex items-center gap-1.5">
                  <ShoppingBag className="h-4 w-4" /> {cartCount}
                </button>
                <button onClick={() => { token = null; setUser(null); setCart([]); setOrders([]); }} className="p-2 rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800" title="Sign out">
                  <LogOut className="h-4 w-4" />
                </button>
              </>
            ) : (
              <div className="flex items-center gap-1.5">
                <button onClick={() => void signIn("customer@scalecart.io", "Password123!")} className="px-3 py-1.5 rounded-xl bg-violet-600 text-white text-xs font-semibold">Demo Customer</button>
                <button onClick={() => void signIn("admin@scalecart.io", "Password123!")} className="px-3 py-1.5 rounded-xl border border-violet-300 dark:border-violet-700 text-xs font-semibold">Demo Admin</button>
              </div>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        {!user && (
          <div className="rounded-2xl bg-gradient-to-r from-violet-700 to-indigo-700 text-white p-6 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold">Flash-Sale Tech Storefront</h1>
              <p className="text-violet-100 text-sm mt-1">Atomic stock reservation prevents overselling during peak traffic spikes.</p>
            </div>
            <form onSubmit={(e) => { e.preventDefault(); void signIn(email, password); }} className="flex flex-wrap gap-2">
              <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" className="rounded-xl px-3 py-2 text-sm text-slate-900 bg-white" />
              <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password" className="rounded-xl px-3 py-2 text-sm text-slate-900 bg-white" />
              <button className="rounded-xl bg-slate-950 px-4 py-2 text-sm font-semibold">Sign In</button>
            </form>
          </div>
        )}

        {view === "shop" ? (
          <>
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search products..." className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 pl-9 pr-3 py-2 text-sm" />
              </div>
              <select value={category} onChange={(e) => setCategory(e.target.value)} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-sm">
                <option value="">All Categories</option>
                {categories.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
              <button onClick={() => setFlashOnly((f) => !f)} className={`px-3.5 py-2 rounded-xl text-sm font-semibold inline-flex items-center gap-1.5 border ${flashOnly ? "bg-amber-500 text-slate-950 border-amber-500" : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"}`}>
                <Zap className="h-4 w-4" /> Flash Sale
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              {products.map((p) => (
                <div key={p.id} className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden flex flex-col">
                  <div className="h-32 flex items-end justify-between p-4 text-white" style={{ background: `linear-gradient(135deg, ${p.accentColor}, #0f172a)` }}>
                    <span className="text-[11px] font-mono opacity-80">{p.sku}</span>
                    {p.isFlashSale && <span className="rounded-full bg-amber-400 text-slate-950 px-2 py-0.5 text-[11px] font-bold">FLASH</span>}
                  </div>
                  <div className="p-4 flex-1 flex flex-col gap-2">
                    <p className="text-xs font-medium text-violet-600 dark:text-violet-400">{p.category} • ★ {p.rating}</p>
                    <h3 className="font-semibold leading-snug">{p.title}</h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 flex-1">{p.description}</p>
                    <div className="flex items-end justify-between pt-2">
                      <div>
                        <span className="text-lg font-bold">${p.price}</span>
                        {p.compareAtPrice && <span className="ml-2 text-xs text-slate-400 line-through">${p.compareAtPrice}</span>}
                        <p className="text-[11px] text-slate-500">{p.stock > 0 ? `${p.stock} left` : "Sold out"}</p>
                      </div>
                      <button disabled={p.stock === 0} onClick={() => void addToCart(p)} className="rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-white px-3.5 py-2 text-xs font-semibold">
                        Add
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </>
        ) : (
          <div className="space-y-4">
            <h2 className="text-2xl font-bold">Orders</h2>
            {orders.length === 0 ? <p className="text-sm text-slate-500">No orders placed yet.</p> : orders.map((o) => (
              <div key={o.id} className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-2">
                <div className="flex justify-between">
                  <code className="font-bold">{o.orderNumber}</code>
                  <span className="rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300 px-2.5 py-0.5 text-xs font-semibold uppercase">{o.status}</span>
                </div>
                <div className="text-sm text-slate-600 dark:text-slate-300 space-y-0.5">
                  {o.items.map((it) => <p key={it.sku}>{it.quantity}× {it.title} — ${it.lineTotal}</p>)}
                </div>
                <p className="font-bold pt-1">Total: ${o.totalAmount}</p>
              </div>
            ))}
          </div>
        )}
      </main>

      {cartOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/50 backdrop-blur-sm">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 h-full p-6 flex flex-col border-l border-slate-200 dark:border-slate-800">
            <div className="flex justify-between items-center pb-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-lg font-bold">Your Cart ({cartCount})</h2>
              <button onClick={() => setCartOpen(false)}><X className="h-5 w-5" /></button>
            </div>
            <div className="flex-1 overflow-y-auto py-4 space-y-3">
              {cart.length === 0 ? <p className="text-sm text-slate-500">Your cart is empty.</p> : cart.map((i) => (
                <div key={i.id} className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 p-3">
                  <div>
                    <p className="text-sm font-semibold">{i.product.title}</p>
                    <p className="text-xs text-slate-500">{i.quantity} × ${i.product.price}</p>
                  </div>
                  <button onClick={() => void removeCartItem(i.id)} className="text-rose-500 p-1"><Trash2 className="h-4 w-4" /></button>
                </div>
              ))}
            </div>
            <div className="border-t border-slate-200 dark:border-slate-800 pt-4 space-y-3">
              <div className="flex justify-between text-lg font-bold"><span>Total</span><span>${cartTotal.toFixed(2)}</span></div>
              <button disabled={cart.length === 0} onClick={() => void checkout()} className="w-full rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-white py-3 font-semibold">
                Place Order (Atomic Reserve)
              </button>
            </div>
          </div>
        </div>
      )}

      {notice && (
        <div className="fixed bottom-4 right-4 z-50 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 px-4 py-3 text-sm font-medium shadow-xl inline-flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 text-emerald-400" /> {notice}
        </div>
      )}
    </div>
  );
}
