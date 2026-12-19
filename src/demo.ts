import type { Imported } from './storage/import'

const files: Record<string, string> = {
  'package.json': `{
  "name": "orbit-store",
  "private": true,
  "scripts": { "dev": "vite" },
  "dependencies": {
    "react": "^19.0.0",
    "react-dom": "^19.0.0",
    "zustand": "^5.0.0",
    "vite": "^6.0.0"
  }
}`,
  'src/App.tsx': `import { ProductGrid } from './components/ProductGrid'
import { CartDrawer } from './components/CartDrawer'
import { Checkout } from './components/Checkout'

/** Eine Produktliste mit Warenkorb und Bestellabschluss. */
export default function App() {
  return (
    <main className="store">
      <ProductGrid />
      <CartDrawer />
      <Checkout />
    </main>
  )
}`,
  'src/components/ProductGrid.tsx': `import { useState, useEffect } from 'react'
import { loadProducts } from '../services/catalog'
import { useCart } from '../store/cartStore'

export function ProductGrid() {
  const [products, setProducts] = useState([])
  const cart = useCart()
  useEffect(() => {
    loadProducts().then(setProducts)
  }, [])

  return <section className="grid">
    {products.map(product =>
      <button key={product.id}
        onClick={() => cart.add(product)}>
        {product.name}
      </button>
    )}
  </section>
}`,
  'src/components/CartDrawer.tsx': `import { useCart, cartTotal } from '../store/cartStore'
import { formatPrice } from '../utils/format'

export function CartDrawer() {
  const { items, remove } = useCart()
  const total = cartTotal(items)

  return <aside className="cart">
    {items.map(item =>
      <button onClick={() => remove(item.id)} key={item.id}>
        {item.name} entfernen
      </button>
    )}
    <output>{formatPrice(total)}</output>
  </aside>
}`,
  'src/components/Checkout.tsx': `import { useCart, cartTotal } from '../store/cartStore'
import { sendOrder } from '../services/orders'

export function Checkout() {
  const cart = useCart()

  async function submitOrder() {
    if (!cart.items.length) return
    const total = cartTotal(cart.items)
    await sendOrder(cart.items, total)
    cart.clear()
  }

  return <button className="primary" onClick={submitOrder}>
    Bestellen
  </button>
}`,
  'src/store/cartStore.ts': `import { create } from 'zustand'
import { calculateTax } from '../utils/pricing'
import type { Product } from '../types/product'

interface Cart {
  items: Product[]
  add: (item: Product) => void
  remove: (id: string) => void
  clear: () => void
}

/** Verwaltet den Warenkorb für Katalog, Seitenleiste und Checkout. */
export const useCart = create<Cart>(set => ({
  items: [],
  add: item => set(state => ({
    items: [...state.items, item]
  })),
  remove: id => set(state => ({
    items: state.items.filter(item => item.id !== id)
  })),
  clear: () => set({ items: [] })
}))

/** Zwischensumme der im Warenkorb enthaltenen Artikel. */
export function subtotal(items: Product[]): number {
  return items.reduce((sum, item) => sum + item.price, 0)
}

/** Gesamtbetrag einschließlich Umsatzsteuer. */
export function cartTotal(items: Product[]): number {
  const net = subtotal(items)
  if (net === 0) return 0
  return net + calculateTax(net)
}`,
  'src/services/catalog.ts': `import { request } from './api'
import type { Product } from '../types/product'

/** Lädt verfügbare Produkte aus dem Katalog. */
export async function loadProducts(): Promise<Product[]> {
  const response = await request('/api/products')
  return response.json()
}`,
  'src/services/orders.ts': `import { postOrder } from './api'
import type { Product } from '../types/product'

export async function sendOrder(items: Product[], total: number) {
  if (total <= 0) throw new Error('Bestellsumme prüfen')
  return postOrder({ items, total })
}`,
  'src/services/api.ts': `export async function request(url: string) {
  const response = await fetch(url)
  if (!response.ok) throw new Error(response.statusText)
  return response
}

export async function postOrder(payload: object) {
  return fetch('/api/orders', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  })
}`,
  'src/utils/pricing.ts': `const taxRate = 0.19

/** Liefert den gerundeten Steuerbetrag. */
export function calculateTax(net: number): number {
  return Math.round(net * taxRate * 100) / 100
}

function legacyDiscount(net: number) {
  return net * 0.9
}`,
  'src/utils/format.ts': `const currency = new Intl.NumberFormat('de-DE', {
  style: 'currency',
  currency: 'EUR'
})

export function formatPrice(value: number) {
  return currency.format(value)
}`,
  'src/types/product.ts': `export interface Product {
  id: string
  name: string
  price: number
}`,
  'src/styles.css': `:root {
  --accent: #5549de;
  --gutter: 16px;
}
.store { padding: var(--gutter); }
.grid { display: grid; gap: var(--gutter); }
.primary { background: var(--accent); color: white; }
.cart { border: 1px solid #ddd; }
@media (min-width: 860px) {
  .grid { grid-template-columns: repeat(3, 1fr); }
}`,
  'server/app.py': `from fastapi import FastAPI
import sqlite3

app = FastAPI()
db = sqlite3.connect("orders.sqlite")

@app.get("/api/products")
def products():
    return db.execute("SELECT id, name, price FROM products").fetchall()

@app.post("/api/orders")
def save_order(payload: dict):
    """Speichert die Bestellung mit ihren Positionen."""
    cursor = db.execute("INSERT INTO orders (total) VALUES (?)", (payload["total"],))
    for item in payload["items"]:
        db.execute("INSERT INTO order_items (order_id, product_id) VALUES (?, ?)", (cursor.lastrowid, item["id"]))
    db.commit()
    return {"id": cursor.lastrowid}`,
  'server/schema.sql': `CREATE TABLE products (
  id TEXT PRIMARY KEY, name TEXT, price REAL
);

CREATE TABLE orders (
  id INTEGER PRIMARY KEY, total REAL
);

CREATE TABLE order_items (
  order_id INTEGER REFERENCES orders(id),
  product_id TEXT REFERENCES products(id)
);`,
}
export const demo: Imported = {
  name: 'orbit-store',
  skipped: 0,
  sources: Object.entries(files).map(([path, code]) => ({ path, code })),
}
