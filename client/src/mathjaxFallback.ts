import { mathjax } from "mathjax-full/js/mathjax.js"; import { TeX } from "mathjax-full/js/input/tex.js"; import { SVG } from "mathjax-full/js/output/svg.js";
import { liteAdaptor } from "mathjax-full/js/adaptors/liteAdaptor.js"; import { RegisterHTMLHandler } from "mathjax-full/js/handlers/html.js";
import { AllPackages } from "mathjax-full/js/input/tex/AllPackages.js"; const adaptor = liteAdaptor(); RegisterHTMLHandler(adaptor);
const mathJaxDocument = mathjax.document("", { InputJax: new TeX({ packages: AllPackages }), OutputJax: new SVG({ fontCache: "local" }), });
export function renderWithMathJaxFallback(value: string, display: boolean): string { const node = mathJaxDocument.convert(value, { display });
  return adaptor.outerHTML(node); }
