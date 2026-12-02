declare global {
  namespace App {
    interface Locals {
      user: { email: string } | null;
    }
    interface PageState {
      /** calque mobile ouvert (tiroir, feuille, palette) : le geste « retour » le referme */
      calque?: string;
    }
  }
}
export {};
