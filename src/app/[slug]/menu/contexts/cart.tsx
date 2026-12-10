"use client";

import type { Product } from "@prisma/client";
import { createContext, type ReactNode, useState } from "react";

export interface CartProduct extends Pick<
  Product,
  "id" | "name" | "price" | "imageUrl"
> {
  quantity: number;
}

export interface ICartContext {
  isOpen: boolean;
  products: CartProduct[];
  total: number;
  totalQuantity: number;

  toggleCart: () => void;

  addProduct: (product: CartProduct) => void;

  decreaseProductQuantity: (productId: string) => void;

  increaseProductQuantity: (productId: string) => void;

  removeProduct: (productId: string) => void;

  clearCart: () => void;
}

export const CartContext = createContext<ICartContext>({
  total: 0,
  totalQuantity: 0,
  isOpen: false,
  products: [],

  toggleCart: () => {},
  addProduct: () => {},
  decreaseProductQuantity: () => {},
  increaseProductQuantity: () => {},
  removeProduct: () => {},
  clearCart: () => {},
});

export const CartProvider = ({ children }: { children: ReactNode }) => {
  const [products, setProducts] = useState<CartProduct[]>([]);

  const [isOpen, setIsOpen] = useState(false);

  const toggleCart = () => {
    setIsOpen((prev) => !prev);
  };

  const total =
    products.reduce(
      (acc, product) =>
        acc + Math.round(product.price * 100) * product.quantity,
      0,
    ) / 100;

  const totalQuantity = products.reduce(
    (acc, product) => acc + product.quantity,
    0,
  );

  const addProduct = (product: CartProduct) => {
    setProducts((prevProducts) => {
      const existing = prevProducts.find((item) => item.id === product.id);

      if (!existing) {
        return [...prevProducts, product];
      }

      return prevProducts.map((item) =>
        item.id === product.id
          ? {
              ...item,
              quantity: item.quantity + product.quantity,
            }
          : item,
      );
    });
  };

  const decreaseProductQuantity = (productId: string) => {
    setProducts((prevProducts) =>
      prevProducts.map((product) => {
        if (product.id !== productId || product.quantity <= 1) {
          return product;
        }

        return {
          ...product,
          quantity: product.quantity - 1,
        };
      }),
    );
  };

  const increaseProductQuantity = (productId: string) => {
    setProducts((prevProducts) =>
      prevProducts.map((product) =>
        product.id === productId
          ? {
              ...product,
              quantity: product.quantity + 1,
            }
          : product,
      ),
    );
  };

  const removeProduct = (productId: string) => {
    setProducts((prevProducts) =>
      prevProducts.filter((product) => product.id !== productId),
    );
  };

  const clearCart = () => {
    setProducts([]);

    setIsOpen(false);
  };

  return (
    <CartContext.Provider
      value={{
        isOpen,
        products,
        toggleCart,
        addProduct,
        decreaseProductQuantity,
        increaseProductQuantity,
        removeProduct,
        clearCart,
        total,
        totalQuantity,
      }}
    >
      {children}
    </CartContext.Provider>
  );
};
