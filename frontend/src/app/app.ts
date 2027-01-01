import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Component, OnInit, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { environment } from '../environments/environment';
import { AuthUser, registerLogoutCallback, setAccessToken } from './auth.interceptor';

interface ApiResponse<T> {
  success: boolean;
  data: T;
  message?: string;
}

interface Product {
  id: string;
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

interface CartItem {
  id: string;
  quantity: number;
  product: Product;
}

interface OrderItem {
  sku: string;
  title: string;
  quantity: number;
  lineTotal: number;
}

interface Order {
  id: string;
  orderNumber: string;
  totalAmount: number;
  status: string;
  createdAt: string;
  items: OrderItem[];
}

@Component({
  selector: 'app-root',
  imports: [FormsModule],
  templateUrl: './app.html',
})
export class App implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly api = environment.apiUrl;

  readonly dark = signal(localStorage.getItem('scalecart_theme') === 'dark');
  readonly user = signal<AuthUser | null>(null);
  readonly products = signal<Product[]>([]);
  readonly cart = signal<CartItem[]>([]);
  readonly orders = signal<Order[]>([]);
  readonly loadingProducts = signal(true);
  readonly error = signal<string | null>(null);

  readonly category = signal('');
  readonly search = signal('');
  readonly flashOnly = signal(false);
  readonly cartOpen = signal(false);
  readonly view = signal<'shop' | 'orders'>('shop');
  readonly notice = signal<string | null>(null);
  readonly checkingOut = signal(false);

  email = '';
  password = '';
  private toastTimer: ReturnType<typeof setTimeout> | null = null;

  readonly categories = computed(() =>
    Array.from(new Set(this.products().map((p) => p.category))).sort()
  );

  readonly cartCount = computed(() =>
    this.cart().reduce((sum, item) => sum + item.quantity, 0)
  );

  readonly cartTotal = computed(() =>
    this.cart().reduce((sum, item) => sum + item.product.price * item.quantity, 0)
  );

  constructor() {
    effect(() => {
      const isDark = this.dark();
      document.documentElement.classList.toggle('dark', isDark);
      localStorage.setItem('scalecart_theme', isDark ? 'dark' : 'light');
    });

    registerLogoutCallback(() => {
      this.user.set(null);
      this.cart.set([]);
      this.orders.set([]);
    });
  }

  async ngOnInit(): Promise<void> {
    await this.loadProducts();
  }

  toggleTheme(): void {
    this.dark.update((d) => !d);
  }

  showToast(message: string): void {
    this.notice.set(message);
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.notice.set(null), 3500);
  }

  async loadProducts(): Promise<void> {
    this.loadingProducts.set(true);
    this.error.set(null);
    let params = new HttpParams();
    if (this.category()) params = params.set('category', this.category());
    if (this.search().trim()) params = params.set('search', this.search().trim());
    if (this.flashOnly()) params = params.set('flashSale', 'true');

    try {
      const res = await firstValueFrom(
        this.http.get<ApiResponse<Product[]>>(`${this.api}/products`, { params })
      );
      this.products.set(res.data);
    } catch (err) {
      this.error.set(this.extractError(err, 'Failed to load catalog'));
    } finally {
      this.loadingProducts.set(false);
    }
  }

  async loadUserData(): Promise<void> {
    if (!this.user()) return;
    try {
      const [cRes, oRes] = await Promise.all([
        firstValueFrom(this.http.get<ApiResponse<CartItem[]>>(`${this.api}/cart`)),
        firstValueFrom(this.http.get<ApiResponse<Order[]>>(`${this.api}/orders`)),
      ]);
      this.cart.set(cRes.data);
      this.orders.set(oRes.data);
    } catch (err) {
      this.showToast(this.extractError(err, 'Failed to sync cart and orders'));
    }
  }

  async signIn(em: string, pw: string): Promise<void> {
    try {
      const res = await firstValueFrom(
        this.http.post<ApiResponse<{ accessToken: string; user: AuthUser }>>(
          `${this.api}/auth/login`,
          { email: em, password: pw }
        )
      );
      setAccessToken(res.data.accessToken);
      this.user.set(res.data.user);
      this.email = '';
      this.password = '';
      this.showToast(`Welcome, ${res.data.user.name}`);
      await this.loadUserData();
    } catch (err) {
      this.showToast(this.extractError(err, 'Invalid credentials'));
    }
  }

  async signOut(): Promise<void> {
    try {
      await firstValueFrom(this.http.post(`${this.api}/auth/logout`, {}));
    } catch {
      // ignore logout transport error
    }
    setAccessToken(null);
    this.user.set(null);
    this.cart.set([]);
    this.orders.set([]);
    this.view.set('shop');
  }

  async onSearchChange(value: string): Promise<void> {
    this.search.set(value);
    await this.loadProducts();
  }

  async onCategoryChange(value: string): Promise<void> {
    this.category.set(value);
    await this.loadProducts();
  }

  async toggleFlashOnly(): Promise<void> {
    this.flashOnly.update((f) => !f);
    await this.loadProducts();
  }

  async addToCart(product: Product): Promise<void> {
    if (!this.user()) {
      this.showToast('Sign in to add items to cart');
      return;
    }
    try {
      const existing = this.cart().find((c) => c.product.id === product.id);
      await firstValueFrom(
        this.http.put(`${this.api}/cart`, {
          productId: product.id,
          quantity: (existing?.quantity ?? 0) + 1,
        })
      );
      await this.loadUserData();
      this.showToast(`Added ${product.title}`);
    } catch (err) {
      this.showToast(this.extractError(err, 'Cannot add item'));
    }
  }

  async removeCartItem(id: string): Promise<void> {
    try {
      await firstValueFrom(this.http.delete(`${this.api}/cart/${id}`));
      await this.loadUserData();
    } catch (err) {
      this.showToast(this.extractError(err, 'Cannot remove item'));
    }
  }

  async checkout(): Promise<void> {
    const currentUser = this.user();
    if (!currentUser || this.cart().length === 0) return;
    this.checkingOut.set(true);
    try {
      const idempotencyKey = `chk-${currentUser.id}-${Date.now()}`;
      await firstValueFrom(
        this.http.post(`${this.api}/orders/checkout`, { idempotencyKey })
      );
      this.showToast('Order placed atomically — inventory reserved!');
      this.cartOpen.set(false);
      this.view.set('orders');
      await Promise.all([this.loadProducts(), this.loadUserData()]);
    } catch (err) {
      this.showToast(this.extractError(err, 'Checkout failed'));
    } finally {
      this.checkingOut.set(false);
    }
  }

  private extractError(err: unknown, fallback: string): string {
    if (err instanceof HttpErrorResponse) {
      const body = err.error as { message?: string } | null;
      if (body?.message) return body.message;
    }
    return fallback;
  }
}
