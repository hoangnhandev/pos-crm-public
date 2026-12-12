// Type shim — pdfmake 0.3.x không ship type declarations.
// Sử dụng gián tiếp qua src/lib/pdf-invoice.ts (typed wrapper). KHÔNG import trực tiếp ở route.
declare module "pdfmake/build/pdfmake" {
  const pdfMake: {
    vfs: Record<string, string>;
    createPdf: (doc: unknown) => {
      download: (filename?: string) => void;
      print: () => void;
    };
  };
  export default pdfMake;
}
declare module "pdfmake/build/vfs_fonts" {
  const vfs: Record<string, string>;
  export default vfs;
}
