/**
 * Spring curves, sampled from a damped oscillator so CSS and the Web Animations
 * API can play them. `bouncy` overshoots about 9%, `soft` about 3%.
 */
export const SPRING = {
  bouncy:
    "linear(0, 0.108, 0.338, 0.59, 0.805, 0.96, 1.051, 1.09, 1.092, 1.072, 1.046, 1.022, 1.004, 0.995, 0.991, 0.992, 0.994, 0.997, 0.999, 1)",
  soft: "linear(0, 0.129, 0.374, 0.608, 0.783, 0.899, 0.968, 1.005, 1.022, 1.027, 1.025, 1.019, 1.014, 1.009, 1.005, 1.003, 1.001, 1)",
  /** For engines without linear(). */
  fallback: "cubic-bezier(0.34, 1.56, 0.64, 1)",
}
