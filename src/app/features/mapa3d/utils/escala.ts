/**
 * Escala de los activos del mapa 3D: una sola para todo lo que está en planta. Las huellas de las construcciones son las del
 * catastro (1×) y las calles caben en el hueco real entre fachadas (scripts/asentar_vias_edificios.py), así que personas y
 * vehículos van también a tamaño real: un auto ocupa lo que ocupa en la calle y una persona, lo que en la acera. Solo las alturas
 * de las construcciones se exageran (ESCALA_ALTURA del mapa, 1,4×) para que se lean desde lejos.
 */
export const ESCALA_ACTIVOS = 1;

/** Medidas reales (m) a las que se normalizan los modelos: se multiplican por ESCALA_ACTIVOS al dibujarlos. */
export const LARGO_REAL = { auto: 4.5, taxi: 4.5, campero: 4.7, bus: 12, camion: 18, moto: 2 } as const;
export const ALTO_PERSONA_REAL = 1.7;
