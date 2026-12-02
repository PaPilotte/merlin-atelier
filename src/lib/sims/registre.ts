import type { Component } from 'svelte';
import Transformation2D from './Transformation2D.svelte';
import Fonction from './Fonction.svelte';
import CircuitLogique from './CircuitLogique.svelte';
import NeuroneLIF from './NeuroneLIF.svelte';
import Hopfield from './Hopfield.svelte';
import SystemeDynamique from './SystemeDynamique.svelte';
import TraceCode from './TraceCode.svelte';

export const REGISTRE: Record<string, Component<{ params?: Record<string, any> }>> = {
  'transformation-2d': Transformation2D,
  fonction: Fonction,
  'circuit-logique': CircuitLogique,
  'neurone-lif': NeuroneLIF,
  hopfield: Hopfield,
  'systeme-dynamique': SystemeDynamique,
  'trace-code': TraceCode
};
