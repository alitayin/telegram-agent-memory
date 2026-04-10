// Compatibility layer.
// Core types now live in ../core/types; this module re-exports them
// so older internal imports still resolve during the transition.

export * from '../core/types';
