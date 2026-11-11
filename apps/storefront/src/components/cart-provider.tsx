'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { usePathname } from 'next/navigation';
import { readBag, type CartSnapshot } from '@/app/actions';
import { createCartCoordinator } from '@/lib/cart-coordinator';
import { BagDrawer } from './bag-drawer';

type CartContextValue = {
  cart: CartSnapshot;
  isOpen: boolean;
  refreshing: boolean;
  mutationPending: boolean;
  openBag: (refresh?: boolean, origin?: HTMLElement | null) => void;
  closeBag: () => void;
  applyCart: (cart: CartSnapshot) => void;
  refreshCart: () => Promise<void>;
  beginMutation: () => boolean;
  endMutation: () => void;
  returnFocusRef: RefObject<HTMLElement | null>;
};
const CartContext = createContext<CartContextValue | null>(null);

export function CartProvider({ initialCart, children }: { initialCart: CartSnapshot; children: ReactNode }) {
  const [cart, setCart] = useState(initialCart);
  const [isOpen, setOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [mutationPending, setMutationPending] = useState(false);
  const coordinator = useRef(createCartCoordinator());
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const pathname = usePathname();
  const previousPath = useRef(pathname);

  const applyCart = useCallback((snapshot: CartSnapshot) => {
    coordinator.current.invalidateReads();
    setRefreshing(false);
    setCart(previous => snapshot.online ? snapshot : { order: previous.order, online: false });
  }, []);

  useEffect(() => { if (!coordinator.current.isMutating()) applyCart(initialCart); }, [initialCart, applyCart]);
  const refreshCart = useCallback(async () => {
    const sequence = coordinator.current.startRead();
    if (sequence === null) return;
    setRefreshing(true);
    try {
      const snapshot = await readBag();
      if (!coordinator.current.acceptsRead(sequence)) return;
      setCart(previous => snapshot.online ? snapshot : { order: previous.order, online: false });
    } catch {
      if (coordinator.current.acceptsRead(sequence)) setCart(previous => ({ ...previous, online: false }));
    } finally {
      if (coordinator.current.acceptsRead(sequence)) setRefreshing(false);
    }
  }, []);
  useEffect(() => {
    if (pathname !== previousPath.current) {
      setOpen(false);
      previousPath.current = pathname;
      void refreshCart();
    }
  }, [pathname, refreshCart]);
  const openBag = useCallback((refresh = true, origin?: HTMLElement | null) => {
    returnFocusRef.current = origin ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    setOpen(true);
    if (refresh) void refreshCart();
  }, [refreshCart]);
  const closeBag = useCallback(() => setOpen(false), []);
  const beginMutation = useCallback(() => {
    if (!coordinator.current.beginMutation()) return false;
    setRefreshing(false);
    setMutationPending(true);
    return true;
  }, []);
  const endMutation = useCallback(() => { coordinator.current.endMutation(); setMutationPending(false); }, []);
  const value = useMemo(() => ({ cart, isOpen, refreshing, mutationPending, openBag, closeBag, applyCart, refreshCart, beginMutation, endMutation, returnFocusRef }), [cart, isOpen, refreshing, mutationPending, openBag, closeBag, applyCart, refreshCart, beginMutation, endMutation]);
  return <CartContext.Provider value={value}>{children}<BagDrawer /></CartContext.Provider>;
}

export function useCart() {
  const value = useContext(CartContext);
  if (!value) throw new Error('Bag controls must be inside the storefront.');
  return value;
}
