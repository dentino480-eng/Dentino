// Decoraciones de temporada. Para sumar otra (Año Nuevo, Halloween) se añade aquí y se dibuja en client/Season.tsx.
export const seasons=['navidad'] as const;
export type Season=typeof seasons[number];
