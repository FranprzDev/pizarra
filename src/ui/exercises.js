// The exercises that ship with the canvas. Each one is a real Análisis I step
// chain: the app does not need a model to know what a step means, only to read
// what the student typed.
export const EXERCISES = [
  {
    id: 'limite',
    title: 'Límite por factorización',
    mode: 'auto',
    consigna: 'Cada paso es una igualdad entre expresiones. El último es el valor del límite.',
    steps: ['(x^2-4)/(x-2) = (x-2)(x+2)/(x-2)', '(x-2)(x+2)/(x-2) = x+2', 'lim x->2 (x+2) = 4'],
  },
  {
    id: 'derivada',
    title: 'Derivada de un polinomio',
    mode: 'auto',
    consigna: 'Escribí la derivada y los pasos intermedios.',
    steps: ['d/dx (x^3-3x^2+2x) = 3x^2-6x+2'],
  },
  {
    id: 'primitiva',
    title: 'Primitiva',
    mode: 'auto',
    consigna: 'La primitiva se verifica al revés: se deriva tu resultado y tiene que volver al integrando.',
    steps: ['int (3x^2+2x) dx = x^3+x^2+C'],
  },
  {
    id: 'despeje',
    title: 'Despeje paso a paso',
    mode: 'equation',
    consigna: 'Cada paso tiene que ser equivalente al anterior: la solución no cambia.',
    steps: ['2x+3 = 7', '2x = 4', 'x = 2'],
  },
];
