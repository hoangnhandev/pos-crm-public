// Mirror của PublicProductDTO (CRM src/lib/types.ts) — KHÔNG chứa costPrice/stock.
export type PublicProduct = {
  id: number;
  name: string;
  price: number;
  imageUrl: string | null;
  category: string | null;
  unit: string;
};
