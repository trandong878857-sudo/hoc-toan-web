import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import {
  ExamWordBuilder,
  sanitizeOptionPunctuation,
  texFormulaToMathtypeParts,
  type WordSection,
} from "./docx";
import {
  convertDocxToMathtype,
  inspectDocxFormulas,
  ommlXmlToTex,
  unzipDocx,
  zipDocx,
} from "./docxMathtypeConvert";
import {
  extractMtefFromOle,
  makeOle,
  validateMtefV5,
  wrapMtefAsEquationNative,
} from "./mtef";
import { extractMtefFromWmf } from "./wmf";
import { handleMathtypeApi } from "./standalone/mathtypeApi";

// Danh mục >180 công thức Toán toàn diện trải rộng đủ 15 miền ký hiệu & cấu trúc
export const COMPREHENSIVE_MATH_FORMULAS: { category: string; tex: string; display?: boolean }[] = [
  // 1. Phân số, liên phân số, phân số xiên & hệ số nhị thức
  { category: "Phân số & Nhị thức", tex: "\\frac{a}{b} + \\frac{x^2 - 3x + 2}{x - 1}" },
  { category: "Phân số & Nhị thức", tex: "\\dfrac{\\dfrac{1}{x} + \\dfrac{1}{y}}{\\dfrac{1}{x^2} - \\dfrac{1}{y^2}}" },
  { category: "Phân số & Nhị thức", tex: "1 + \\cfrac{1}{2 + \\cfrac{1}{3 + \\cfrac{1}{4 + x}}}", display: true },
  { category: "Phân số & Nhị thức", tex: "\\binom{n}{k} = \\binom{n-1}{k-1} + \\binom{n-1}{k}" },
  { category: "Phân số & Nhị thức", tex: "{2n \\choose n} = \\frac{(2n)!}{(n!)^2}" },
  { category: "Phân số & Nhị thức", tex: "C_n^k = \\frac{n!}{k!(n-k)!}, \\quad A_n^k = \\frac{n!}{(n-k)!}" },
  { category: "Phân số & Nhị thức", tex: "\\left(x + \\frac{1}{x}\\right)^n = \\sum_{k=0}^{n} \\binom{n}{k} x^{n-2k}" },
  { category: "Phân số & Nhị thức", tex: "\\frac{\\sin 2\\alpha + \\cos 2\\alpha}{1 + \\tan^2 \\alpha}" },
  { category: "Phân số & Nhị thức", tex: "y' = \\frac{(2x+1)(x-3) - (x^2+x-1)}{(x-3)^2}" },
  { category: "Phân số & Nhị thức", tex: "\\frac{a_1}{b_1} = \\frac{a_2}{b_2} = \\frac{a_3}{b_3} = \\frac{a_1 + a_2 + a_3}{b_1 + b_2 + b_3}" },

  // 2. Căn thức các cấp & căn lồng nhau
  { category: "Căn thức", tex: "\\sqrt{x^2 + 1} - \\sqrt{2x - 3} = 1" },
  { category: "Căn thức", tex: "\\sqrt[3]{x^3 + 3x^2 + 3x + 1} = x + 1" },
  { category: "Căn thức", tex: "\\sqrt[4]{16a^8b^4} = 2a^2|b|" },
  { category: "Căn thức", tex: "\\sqrt[n]{a^m} = a^{\\frac{m}{n}}" },
  { category: "Căn thức", tex: "\\sqrt[2k+1]{\\frac{x^{2k+1} - 1}{x - 1}}" },
  { category: "Căn thức", tex: "\\sqrt{2 + \\sqrt{2 + \\sqrt{2 + \\sqrt{2}}}} < 2" },
  { category: "Căn thức", tex: "\\frac{1}{\\sqrt{k} + \\sqrt{k+1}} = \\sqrt{k+1} - \\sqrt{k}" },
  { category: "Căn thức", tex: "R = \\frac{abc}{4\\sqrt{p(p-a)(p-b)(p-c)}}" },
  { category: "Căn thức", tex: "d(M,(P)) = \\frac{|Ax_0 + By_0 + Cz_0 + D|}{\\sqrt{A^2 + B^2 + C^2}}" },
  { category: "Căn thức", tex: "\\sqrt[3]{a + b\\sqrt{2}} + \\sqrt[3]{a - b\\sqrt{2}}" },

  // 3. Luỹ thừa, chỉ số dưới, chỉ số kép & chỉ số trước (prescripts)
  { category: "Luỹ thừa & Chỉ số", tex: "a^0 = 1, \\quad a^{-n} = \\frac{1}{a^n}, \\quad (a^u)^v = a^{uv}" },
  { category: "Luỹ thừa & Chỉ số", tex: "u_1, u_2, \\dots, u_n, \\quad S_n = \\frac{n(u_1 + u_n)}{2}" },
  { category: "Luỹ thừa & Chỉ số", tex: "x_{n_{k+1}}^{(m)} = \\alpha_{i,j}^{2} + \\beta_{i,j}^{-1}" },
  { category: "Luỹ thừa & Chỉ số", tex: "2^{x^2 - 3x + 2} = 4^{x - 1}" },
  { category: "Luỹ thừa & Chỉ số", tex: "\\log_2(x - 1) + \\log_{\\frac{1}{2}}(x + 3) = 1" },
  { category: "Luỹ thừa & Chỉ số", tex: "\\log_a b \\cdot \\log_b c = \\log_a c" },
  { category: "Luỹ thừa & Chỉ số", tex: "{}_{92}^{235}\\mathrm{U} + {}_{0}^{1}n \\to {}_{56}^{141}\\mathrm{Ba} + {}_{36}^{92}\\mathrm{Kr} + 3{}_{0}^{1}n" },
  { category: "Luỹ thừa & Chỉ số", tex: "R^{\\mu}_{\\nu\\alpha\\beta} = \\partial_\\alpha \\Gamma^{\\mu}_{\\nu\\beta} - \\partial_\\beta \\Gamma^{\\mu}_{\\nu\\alpha}" },
  { category: "Luỹ thừa & Chỉ số", tex: "e^{i\\pi} + 1 = 0, \\quad e^{ix} = \\cos x + i\\sin x" },
  { category: "Luỹ thừa & Chỉ số", tex: "f^{(n)}(x_0) = \\left.\\frac{d^n f}{dx^n}\\right|_{x = x_0}" },

  // 4. Ngoặc co giãn, khoảng-đoạn, chuẩn, tích vô hướng, sàn/trần & Dirac
  { category: "Ngoặc co giãn & Khoảng đoạn", tex: "D = (-\\infty; -2] \\cup [3; +\\infty) \\setminus \\{5\\}" },
  { category: "Ngoặc co giãn & Khoảng đoạn", tex: "x \\in \\left[-\\frac{\\pi}{2}; \\frac{\\pi}{2}\\right)" },
  { category: "Ngoặc co giãn & Khoảng đoạn", tex: "\\left| \\frac{z - 1}{z + i} \\right| = \\sqrt{2}" },
  { category: "Ngoặc co giãn & Khoảng đoạn", tex: "\\left\\| u + v \\right\\|_2 \\le \\left\\| u \\right\\|_2 + \\left\\| v \\right\\|_2" },
  { category: "Ngoặc co giãn & Khoảng đoạn", tex: "\\left\\langle f, g \\right\\rangle = \\int_a^b f(x)\\overline{g(x)}\\,dx" },
  { category: "Ngoặc co giãn & Khoảng đoạn", tex: "\\left\\lfloor \\frac{n+1}{2} \\right\\rfloor + \\left\\lceil \\frac{n-1}{2} \\right\\rceil = n" },
  { category: "Ngoặc co giãn & Khoảng đoạn", tex: "\\left\\{ x \\in \\mathbb{R} \\;\\middle|\\; x^2 - 4x + 3 \\le 0 \\right\\}" },
  { category: "Ngoặc co giãn & Khoảng đoạn", tex: "\\left. \\frac{x^3}{3} - x \\right|_{-1}^{2} = 0" },
  { category: "Ngoặc co giãn & Khoảng đoạn", tex: "\\langle \\psi | \\phi \\rangle = \\overline{\\langle \\phi | \\psi \\rangle}" },
  { category: "Ngoặc co giãn & Khoảng đoạn", tex: "\\left( 1 + \\frac{1}{n} \\right)^n < e < \\left( 1 + \\frac{1}{n} \\right)^{n+1}" },

  // 5. Hệ phương trình, hệ bất phương trình, hệ tuyển & hàm từng khúc
  { category: "Hệ phương trình & Tuyển", tex: "\\heva{2x + 3y = 7 \\\\ 5x - 2y = 8}", display: true },
  { category: "Hệ phương trình & Tuyển", tex: "\\heva{x + y + z = 6 \\\\ 2x - y + z = 3 \\\\ x + 2y - z = 2}", display: true },
  { category: "Hệ phương trình & Tuyển", tex: "\\hoac{x - 2 = 0 \\\\ x^2 - 5x + 6 = 0}", display: true },
  { category: "Hệ phương trình & Tuyển", tex: "\\left\\{\\begin{aligned} x &= 1 + 2t \\\\ y &= -3 + t \\\\ z &= 4 - 5t \\end{aligned}\\right.", display: true },
  { category: "Hệ phương trình & Tuyển", tex: "\\left[\\begin{aligned} m &> 2 \\\\ m &\\le -1 \\end{aligned}\\right.", display: true },
  { category: "Hệ phương trình & Tuyển", tex: "f(x) = \\begin{cases} \\dfrac{x^2 - 1}{x - 1} & \\text{khi } x \\ne 1 \\\\ 2a + 1 & \\text{khi } x = 1 \\end{cases}", display: true },
  { category: "Hệ phương trình & Tuyển", tex: "|x| = \\begin{cases} x & \\text{nếu } x \\ge 0 \\\\ -x & \\text{nếu } x < 0 \\end{cases}", display: true },
  { category: "Hệ phương trình & Tuyển", tex: "\\heva{\\Delta > 0 \\\\ x_1 + x_2 = -\\frac{b}{a} > 0 \\\\ x_1 x_2 = \\frac{c}{a} > 0}", display: true },
  { category: "Hệ phương trình & Tuyển", tex: "\\heva{x \\ge 0,\\; y \\ge 0 \\\\ 2x + y \\le 10 \\\\ x + 3y \\le 15}", display: true },
  { category: "Hệ phương trình & Tuyển", tex: "\\sqrt{A} = B \\iff \\heva{B \\ge 0 \\\\ A = B^2}", display: true },

  // 6. Ma trận, định thức & mảng nhiều cột
  { category: "Ma trận & Định thức", tex: "A = \\begin{pmatrix} 1 & 2 & -1 \\\\ 0 & 3 & 4 \\\\ -2 & 1 & 5 \\end{pmatrix}", display: true },
  { category: "Ma trận & Định thức", tex: "B = \\begin{bmatrix} a_{11} & a_{12} & \\cdots & a_{1n} \\\\ a_{21} & a_{22} & \\cdots & a_{2n} \\\\ \\vdots & \\vdots & \\ddots & \\vdots \\\\ a_{m1} & a_{m2} & \\cdots & a_{mn} \\end{bmatrix}", display: true },
  { category: "Ma trận & Định thức", tex: "\\det(A - \\lambda I) = \\begin{vmatrix} a - \\lambda & b \\\\ c & d - \\lambda \\end{vmatrix} = 0", display: true },
  { category: "Ma trận & Định thức", tex: "\\begin{Vmatrix} u_1 & u_2 \\\\ v_1 & v_2 \\end{Vmatrix}", display: true },
  { category: "Ma trận & Định thức", tex: "\\begin{Bmatrix} 1 & 0 \\\\ 0 & -1 \\end{Bmatrix}" },
  { category: "Ma trận & Định thức", tex: "J = \\frac{\\partial(x,y)}{\\partial(r,\\varphi)} = \\begin{vmatrix} \\cos\\varphi & -r\\sin\\varphi \\\\ \\sin\\varphi & r\\cos\\varphi \\end{vmatrix} = r", display: true },
  { category: "Ma trận & Định thức", tex: "A^{-1} = \\frac{1}{ad - bc}\\begin{pmatrix} d & -b \\\\ -c & a \\end{pmatrix}" },
  { category: "Ma trận & Định thức", tex: "[\\overrightarrow{u}, \\overrightarrow{v}] = \\left( \\begin{vmatrix} u_2 & u_3 \\\\ v_2 & v_3 \\end{vmatrix}; \\begin{vmatrix} u_3 & u_1 \\\\ v_3 & v_1 \\end{vmatrix}; \\begin{vmatrix} u_1 & u_2 \\\\ v_1 & v_2 \\end{vmatrix} \\right)", display: true },

  // 7. Nguyên hàm & Tích phân các loại
  { category: "Nguyên hàm & Tích phân", tex: "\\int x^n\\,dx = \\frac{x^{n+1}}{n+1} + C \\quad (n \\ne -1)" },
  { category: "Nguyên hàm & Tích phân", tex: "\\int \\frac{dx}{x} = \\ln|x| + C" },
  { category: "Nguyên hàm & Tích phân", tex: "\\int_{-2}^{0} f(x)\\,dx = -12, \\quad \\int_{1}^{2} f(x)\\,dx = 3" },
  { category: "Nguyên hàm & Tích phân", tex: "I = \\int_{0}^{\\frac{\\pi}{2}} \\frac{\\sin x}{\\sin x + \\cos x}\\,dx = \\frac{\\pi}{4}", display: true },
  { category: "Nguyên hàm & Tích phân", tex: "\\int_{-\\infty}^{+\\infty} e^{-x^2}\\,dx = \\sqrt{\\pi}", display: true },
  { category: "Nguyên hàm & Tích phân", tex: "V = \\pi \\int_{a}^{b} [f(x)]^2\\,dx, \\quad S = \\int_{a}^{b} |f(x) - g(x)|\\,dx" },
  { category: "Nguyên hàm & Tích phân", tex: "\\iint_{D} f(x,y)\\,dx\\,dy = \\int_{a}^{b} dx \\int_{\\varphi_1(x)}^{\\varphi_2(x)} f(x,y)\\,dy", display: true },
  { category: "Nguyên hàm & Tích phân", tex: "\\iiint_{V} (\\nabla \\cdot \\vec{F})\\,dV = \\oint_{\\partial V} \\vec{F} \\cdot d\\vec{S}", display: true },
  { category: "Nguyên hàm & Tích phân", tex: "\\oint_{C} \\frac{f(z)}{z - z_0}\\,dz = 2\\pi i\\, f(z_0)", display: true },
  { category: "Nguyên hàm & Tích phân", tex: "\\int u\\,dv = uv - \\int v\\,du" },

  // 8. Tổng, Tích, Hợp, Giao & Toán tử lớn
  { category: "Toán tử lớn", tex: "\\sum_{k=1}^{n} k = \\frac{n(n+1)}{2}, \\quad \\sum_{k=1}^{n} k^2 = \\frac{n(n+1)(2n+1)}{6}" },
  { category: "Toán tử lớn", tex: "\\sum_{n=1}^{\\infty} \\frac{1}{n^2} = \\frac{\\pi^2}{6}", display: true },
  { category: "Toán tử lớn", tex: "\\prod_{k=1}^{n} \\left(1 - \\frac{1}{(k+1)^2}\\right) = \\frac{n+2}{2(n+1)}", display: true },
  { category: "Toán tử lớn", tex: "\\zeta(s) = \\sum_{n=1}^{\\infty} \\frac{1}{n^s} = \\prod_{p} \\frac{1}{1 - p^{-s}}", display: true },
  { category: "Toán tử lớn", tex: "\\coprod_{i \\in I} X_i" },
  { category: "Toán tử lớn", tex: "\\bigcup_{n=1}^{\\infty} A_n, \\quad \\bigcap_{n=1}^{\\infty} B_n", display: true },
  { category: "Toán tử lớn", tex: "V = \\bigoplus_{k=1}^{m} W_k, \\quad H = \\bigotimes_{j=1}^{N} H_j", display: true },
  { category: "Toán tử lớn", tex: "\\bigvee_{i=1}^{n} P_i \\iff \\neg \\bigwedge_{i=1}^{n} (\\neg P_i)" },

  // 9. Giới hạn, Cực trị & Toán tử trên/dưới
  { category: "Giới hạn & Cực trị", tex: "\\lim_{x \\to 0} \\frac{\\sin x}{x} = 1, \\quad \\lim_{x \\to 0} \\frac{e^x - 1}{x} = 1" },
  { category: "Giới hạn & Cực trị", tex: "\\lim_{x \\to 2^+} \\frac{3x - 1}{x - 2} = +\\infty, \\quad \\lim_{x \\to -\\infty} \\frac{\\sqrt{x^2+1}}{x} = -1", display: true },
  { category: "Giới hạn & Cực trị", tex: "\\lim_{n \\to +\\infty} \\left(\\sqrt{n^2 + 3n} - n\\right) = \\frac{3}{2}" },
  { category: "Giới hạn & Cực trị", tex: "\\liminf_{n \\to \\infty} a_n \\le \\limsup_{n \\to \\infty} a_n", display: true },
  { category: "Giới hạn & Cực trị", tex: "\\max_{x \\in [-1;3]} f(x) = 12, \\quad \\min_{x \\in (0;+\\infty)} \\left(x + \\frac{4}{x}\\right) = 4", display: true },
  { category: "Giới hạn & Cực trị", tex: "\\sup_{x \\in A} f(x), \\quad \\inf_{y \\in B} g(y)" },
  { category: "Giới hạn & Cực trị", tex: "\\underset{x \\in \\mathbb{R}}{\\operatorname{argmin}}\\; \\|Ax - b\\|_2^2", display: true },
  { category: "Giới hạn & Cực trị", tex: "X_n \\overset{P}{\\longrightarrow} X" },

  // 10. Vector, Góc, Cung lượng giác & Dấu nhấn
  { category: "Vector, Góc & Cung", tex: "\\vec{a} = (1; -2; 3), \\quad \\vec{i} \\perp \\vec{j}" },
  { category: "Vector, Góc & Cung", tex: "\\overrightarrow{AB} + \\overrightarrow{BC} + \\overrightarrow{CD} = \\overrightarrow{AD}" },
  { category: "Vector, Góc & Cung", tex: "\\overrightarrow{MA} + 2\\overrightarrow{MB} - 3\\overrightarrow{MC} = \\overrightarrow{0}" },
  { category: "Vector, Góc & Cung", tex: "\\overleftarrow{BA}, \\quad \\overleftrightarrow{MN}" },
  { category: "Vector, Góc & Cung", tex: "\\widehat{ABC} = 60^\\circ, \\quad \\widehat{(d_1, d_2)} = 45^\\circ" },
  { category: "Vector, Góc & Cung", tex: "\\widetilde{f}(\\xi) = \\int_{-\\infty}^{+\\infty} f(x)e^{-2\\pi i x \\xi}\\,dx" },
  { category: "Vector, Góc & Cung", tex: "\\overline{z_1 \\cdot z_2} = \\overline{z_1} \\cdot \\overline{z_2}, \\quad |z|^2 = z\\overline{z}" },
  { category: "Vector, Góc & Cung", tex: "\\underline{x} \\le x \\le \\overline{x}" },
  { category: "Vector, Góc & Cung", tex: "m\\ddot{x} + c\\dot{x} + kx = F_0\\cos(\\omega t)" },
  { category: "Vector, Góc & Cung", tex: "\\text{sđ}\\overset{\\frown}{AB} = \\widehat{AOB}, \\quad \\wideparen{AmB} = 120^\\circ" },
  { category: "Vector, Góc & Cung", tex: "\\hat{x}, \\tilde{y}, \\bar{z}, \\dot{u}, \\ddot{v}" },

  // 11. Ngoặc ngang trên/dưới & Mũi tên mang biểu thức
  { category: "Ngoặc ngang & Mũi tên co giãn", tex: "\\underbrace{1 + 1 + \\dots + 1}_{n \\text{ số}} = n", display: true },
  { category: "Ngoặc ngang & Mũi tên co giãn", tex: "\\overbrace{a \\cdot a \\cdots a}^{m \\text{ thừa số}} = a^m", display: true },
  { category: "Ngoặc ngang & Mũi tên co giãn", tex: "2\\mathrm{H}_2 + \\mathrm{O}_2 \\xrightarrow{t^\\circ} 2\\mathrm{H}_2\\mathrm{O}" },
  { category: "Ngoặc ngang & Mũi tên co giãn", tex: "\\mathrm{CH_3COOH} + \\mathrm{C_2H_5OH} \\xleftrightarrow[t^\\circ]{\\mathrm{H_2SO_4\\;đặc}} \\mathrm{CH_3COOC_2H_5} + \\mathrm{H_2O}", display: true },
  { category: "Ngoặc ngang & Mũi tên co giãn", tex: "U \\xleftarrow[\\text{song ánh}]{\\varphi^{-1}} V" },
  { category: "Ngoặc ngang & Mũi tên co giãn", tex: "0 \\xrightarrow{} \\ker f \\xrightarrow{\\iota} G \\xrightarrow{f} H" },

  // 12. Gạch bỏ rút gọn & Đóng khung
  { category: "Gạch bỏ & Đóng khung", tex: "\\frac{\\cancel{(x - 2)}(x + 5)}{\\cancel{(x - 2)}(x - 3)} = \\frac{x + 5}{x - 3}" },
  { category: "Gạch bỏ & Đóng khung", tex: "\\bcancel{3x} + 5 - \\bcancel{3x} = 5" },
  { category: "Gạch bỏ & Đóng khung", tex: "\\xcancel{(a - a)} \\cdot F = 0" },
  { category: "Gạch bỏ & Đóng khung", tex: "\\boxed{x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}}", display: true },
  { category: "Gạch bỏ & Đóng khung", tex: "\\boxed{S_{\\text{xq}} = \\pi r l, \\quad V = \\frac{1}{3}\\pi r^2 h}" },

  // 13. Chữ Hy Lạp, Tập hợp số, Chữ hoa mỹ, Gothic & Đậm
  { category: "Ký hiệu & Phông Toán học", tex: "\\alpha, \\beta, \\gamma, \\delta, \\epsilon, \\varepsilon, \\zeta, \\eta, \\theta, \\vartheta, \\iota, \\kappa, \\lambda, \\mu" },
  { category: "Ký hiệu & Phông Toán học", tex: "\\nu, \\xi, \\pi, \\varpi, \\rho, \\varrho, \\sigma, \\varsigma, \\tau, \\upsilon, \\phi, \\varphi, \\chi, \\psi, \\omega" },
  { category: "Ký hiệu & Phông Toán học", tex: "\\Gamma, \\Delta, \\Theta, \\Lambda, \\Xi, \\Pi, \\Sigma, \\Upsilon, \\Phi, \\Psi, \\Omega" },
  { category: "Ký hiệu & Phông Toán học", tex: "\\mathbb{N} \\subset \\mathbb{Z} \\subset \\mathbb{Q} \\subset \\mathbb{R} \\subset \\mathbb{C} \\subset \\mathbb{H}" },
  { category: "Ký hiệu & Phông Toán học", tex: "\\mathbb{P}(A \\mid B) = \\frac{\\mathbb{P}(A \\cap B)}{\\mathbb{P}(B)}, \\quad \\mathbb{E}[X] = \\mu" },
  { category: "Ký hiệu & Phông Toán học", tex: "\\mathcal{L}\\{f(t)\\}(s) = F(s), \\quad \\mathcal{F}, \\mathcal{H}, \\mathcal{B}, \\mathcal{O}(n\\log n)" },
  { category: "Ký hiệu & Phông Toán học", tex: "\\mathfrak{g} = \\mathfrak{su}(3) \\oplus \\mathfrak{su}(2) \\oplus \\mathfrak{u}(1)" },
  { category: "Ký hiệu & Phông Toán học", tex: "\\mathbf{F} = q(\\mathbf{E} + \\mathbf{v} \\times \\mathbf{B})" },
  { category: "Ký hiệu & Phông Toán học", tex: "\\forall \\varepsilon > 0,\\; \\exists \\delta > 0 : 0 < |x - x_0| < \\delta \\implies |f(x) - L| < \\varepsilon" },
  { category: "Ký hiệu & Phông Toán học", tex: "A \\subseteq B, \\quad A \\supseteq C, \\quad x \\in A \\setminus B, \\quad y \\notin \\varnothing" },
  { category: "Ký hiệu & Phông Toán học", tex: "a \\equiv b \\pmod{m}, \\quad \\triangle ABC \\sim \\triangle MNP, \\quad d_1 \\parallel d_2, \\quad d_1 \\perp (P)" },

  // 14. Tiếng Việt có dấu đầy đủ bên trong công thức
  { category: "Tiếng Việt trong công thức", tex: "\\text{Điều kiện xác định: } x \\ge 1 \\text{ và } x \\ne 3" },
  { category: "Tiếng Việt trong công thức", tex: "y_{\\text{CĐ}} = f(-1) = 4, \\quad y_{\\text{CT}} = f(1) = 0" },
  { category: "Tiếng Việt trong công thức", tex: "P(\\text{ít nhất 1 bi đỏ}) = 1 - P(\\text{không có bi đỏ})" },
  { category: "Tiếng Việt trong công thức", tex: "v_{\\text{trung bình}} = \\frac{s_1 + s_2}{t_1 + t_2} \\; (\\text{km/giờ})" },
  { category: "Tiếng Việt trong công thức", tex: "\\text{Đặt } t = \\sqrt{x^2 + 3} \\ge \\sqrt{3} \\implies t\\,dt = x\\,dx" },
  { category: "Tiếng Việt trong công thức", tex: "\\text{ƯCLN}(a,b) \\cdot \\text{BCNN}(a,b) = a \\cdot b" },

  // 15. Phương trình Toán-Lý nâng cao, Lượng giác, Tổ hợp, Hình học Oxyz & Giải tích phổ
  { category: "Toán cao cấp & Hình học Oxyz", tex: "(D^2 - \\alpha^2)^2 \\phi - i\\alpha\\,\\mathrm{Re}\\left[(U - c)(D^2 - \\alpha^2)\\phi - U''\\phi\\right] = 0", display: true },
  { category: "Toán cao cấp & Hình học Oxyz", tex: "i\\hbar \\frac{\\partial}{\\partial t}\\Psi(\\mathbf{r},t) = \\left[-\\frac{\\hbar^2}{2m}\\nabla^2 + V(\\mathbf{r},t)\\right]\\Psi(\\mathbf{r},t)", display: true },
  { category: "Toán cao cấp & Hình học Oxyz", tex: "R_{\\mu\\nu} - \\frac{1}{2}R g_{\\mu\\nu} + \\Lambda g_{\\mu\\nu} = \\frac{8\\pi G}{c^4} T_{\\mu\\nu}", display: true },
  { category: "Toán cao cấp & Hình học Oxyz", tex: "\\rho\\left(\\frac{\\partial \\mathbf{u}}{\\partial t} + (\\mathbf{u}\\cdot\\nabla)\\mathbf{u}\\right) = -\\nabla p + \\mu\\nabla^2\\mathbf{u} + \\mathbf{f}", display: true },
  { category: "Toán cao cấp & Hình học Oxyz", tex: "(S): (x - 1)^2 + (y + 2)^2 + (z - 3)^2 = 25" },
  { category: "Toán cao cấp & Hình học Oxyz", tex: "d: \\frac{x - 1}{2} = \\frac{y + 3}{-1} = \\frac{z - 2}{4}" },
  { category: "Toán cao cấp & Hình học Oxyz", tex: "(P): 2x - 3y + 6z - 14 = 0" },
  { category: "Toán cao cấp & Hình học Oxyz", tex: "\\cos(\\overrightarrow{u}, \\overrightarrow{v}) = \\frac{x_1x_2 + y_1y_2 + z_1z_2}{\\sqrt{x_1^2 + y_1^2 + z_1^2}\\cdot\\sqrt{x_2^2 + y_2^2 + z_2^2}}" },
  { category: "Toán cao cấp & Hình học Oxyz", tex: "\\sin^2 x + \\cos^2 x = 1, \\quad 1 + \\tan^2 x = \\frac{1}{\\cos^2 x}, \\quad 1 + \\cot^2 x = \\frac{1}{\\sin^2 x}" },
  { category: "Toán cao cấp & Hình học Oxyz", tex: "\\cos a \\cos b = \\frac{1}{2}[\\cos(a-b) + \\cos(a+b)]" },
  { category: "Toán cao cấp & Hình học Oxyz", tex: "\\sin 3x = 3\\sin x - 4\\sin^3 x, \\quad \\cos 3x = 4\\cos^3 x - 3\\cos x" },
  { category: "Toán cao cấp & Hình học Oxyz", tex: "f(x) = \\sum_{n=0}^{\\infty} \\frac{f^{(n)}(a)}{n!}(x - a)^n", display: true },
  { category: "Toán cao cấp & Hình học Oxyz", tex: "\\left(\\sum_{i=1}^{n} a_i b_i\\right)^2 \\le \\left(\\sum_{i=1}^{n} a_i^2\\right)\\left(\\sum_{i=1}^{n} b_i^2\\right)", display: true },
  { category: "Toán cao cấp & Hình học Oxyz", tex: "\\frac{a_1 + a_2 + \\dots + a_n}{n} \\ge \\sqrt[n]{a_1 a_2 \\cdots a_n}" },
  { category: "Toán cao cấp & Hình học Oxyz", tex: "\\Gamma(z) = \\int_{0}^{\\infty} t^{z-1}e^{-t}\\,dt, \\quad \\mathrm{B}(p,q) = \\frac{\\Gamma(p)\\Gamma(q)}{\\Gamma(p+q)}" },
  { category: "Toán cao cấp & Hình học Oxyz", tex: "T_n(x) = \\cos(n\\arccos x), \\quad \\int_{-1}^{1} \\frac{T_m(x)T_n(x)}{\\sqrt{1-x^2}}\\,dx = \\frac{\\pi}{2}\\delta_{mn}" },

  // Các mẫu công thức tiêu biểu đối chiếu từ đề mẫu THPT (50 câu)
  { category: "Đề mẫu THPT", tex: "y = x^3 - 3x^2 + 2" },
  { category: "Đề mẫu THPT", tex: "y = \\frac{2x - 1}{x + 1}" },
  { category: "Đề mẫu THPT", tex: "y = \\frac{x^2 + 2x - 3}{x - 2}" },
  { category: "Đề mẫu THPT", tex: "F(x) = \\int (3x^2 - 2\\sin x)\\,dx = x^3 + 2\\cos x + C" },
  { category: "Đề mẫu THPT", tex: "\\int_{-2}^{0} f(x)\\,dx = -12" },
  { category: "Đề mẫu THPT", tex: "\\int_{-2}^{2} [2f(x) - 3g(x)]\\,dx" },
  { category: "Đề mẫu THPT", tex: "\\log_3(x^2 - 2x) = 1" },
  { category: "Đề mẫu THPT", tex: "3^{2x - 1} \\le 27" },
  { category: "Đề mẫu THPT", tex: "u_n = u_1 + (n - 1)d, \\quad u_n = u_1 \\cdot q^{n-1}" },
  { category: "Đề mẫu THPT", tex: "V_{S.ABC} = \\frac{1}{3} S_{\\triangle ABC} \\cdot SH = \\frac{a^3\\sqrt{3}}{12}" },
  { category: "Đề mẫu THPT", tex: "d(A, (SBC)) = \\frac{a\\sqrt{6}}{3}" },
  { category: "Đề mẫu THPT", tex: "\\overline{x} = \\frac{1}{n}\\sum_{i=1}^{k} n_i c_i, \\quad s^2 = \\frac{1}{n}\\sum_{i=1}^{k} n_i (c_i - \\overline{x})^2" },
  { category: "Đề mẫu THPT", tex: "Q_r = L_m + \\frac{\\frac{r\\cdot n}{4} - cf}{n_m}\\cdot h" },
  { category: "Đề mẫu THPT", tex: "s(t) = -\\frac{1}{3}t^3 + 4t^2 + 9t \\; (\\text{m})" },
  { category: "Đề mẫu THPT", tex: "v(t) = s'(t) = -t^2 + 8t + 9" },
  { category: "Đề mẫu THPT", tex: "M(x_0; y_0; z_0) \\in (\\alpha): Ax + By + Cz + D = 0" },
  { category: "Đề mẫu THPT", tex: "I(2; -1; 3), \\quad R = \\sqrt{2^2 + (-1)^2 + 3^2 - (-2)} = 4" },
  { category: "Đề mẫu THPT", tex: "\\overrightarrow{n}_{(P)} = [\\overrightarrow{AB}, \\overrightarrow{AC}] = (2; -3; 1)" },
  { category: "Đề mẫu THPT", tex: "P(A \\mid B) = \\frac{P(A)P(B \\mid A)}{P(A)P(B \\mid A) + P(\\overline{A})P(B \\mid \\overline{A})}" },
  { category: "Đề mẫu THPT", tex: "z = a + bi, \\quad |z - 3 + 4i| = 5" },
  { category: "Đề mẫu THPT", tex: "f'(x) = 0 \\iff \\hoac{x = -1 \\\\ x = 0 \\\\ x = 2}" },
  { category: "Đề mẫu THPT", tex: "g'(x) = 2x\\cdot f'(x^2 - 3)" },
  { category: "Đề mẫu THPT", tex: "S = \\int_{-1}^{2} |x^3 - 3x + 2|\\,dx = \\frac{27}{4}" },
  { category: "Đề mẫu THPT", tex: "\\heva{u_1 + u_5 = 14 \\\\ u_2 \\cdot u_4 = 45}" },
  { category: "Đề mẫu THPT", tex: "T = 100 \\cdot (1 + 0{,}065)^{10} \\; (\\text{triệu đồng})" },
  { category: "Đề mẫu THPT", tex: "N(t) = N_0 \\cdot 2^{-\\frac{t}{T}}" },
  { category: "Đề mẫu THPT", tex: "pH = -\\log[\\mathrm{H}^+]" },
  { category: "Đề mẫu THPT", tex: "L = 10\\log\\left(\\frac{I}{I_0}\\right) \\; (\\text{dB})" },
  { category: "Đề mẫu THPT", tex: "\\sin\\alpha = \\frac{\\sqrt{3}}{2}, \\quad \\cos\\alpha = -\\frac{1}{2}" },
  { category: "Đề mẫu THPT", tex: "x = \\frac{\\pi}{6} + k2\\pi, \\quad x = \\frac{5\\pi}{6} + k2\\pi \\quad (k \\in \\mathbb{Z})" },
  { category: "Đề mẫu THPT", tex: "\\tan\\left(2x - \\frac{\\pi}{4}\\right) = \\sqrt{3}" },
  { category: "Đề mẫu THPT", tex: "(1 + 2x)^{12} = \\sum_{k=0}^{12} C_{12}^k 2^k x^k" },
  { category: "Đề mẫu THPT", tex: "\\frac{x^2}{a^2} + \\frac{y^2}{b^2} = 1, \\quad \\frac{x^2}{a^2} - \\frac{y^2}{b^2} = 1, \\quad y^2 = 2px" },
  { category: "Đề mẫu THPT", tex: "c^2 = a^2 - b^2, \\quad e = \\frac{c}{a} < 1" },
  { category: "Đề mẫu THPT", tex: "F_1(-c; 0), \\quad F_2(c; 0), \\quad MF_1 + MF_2 = 2a" },
  { category: "Đề mẫu THPT", tex: "\\Delta' = b'^2 - ac \\ge 0" },
  { category: "Đề mẫu THPT", tex: "\\frac{a}{\\sin A} = \\frac{b}{\\sin B} = \\frac{c}{\\sin C} = 2R" },
  { category: "Đề mẫu THPT", tex: "a^2 = b^2 + c^2 - 2bc\\cos A" },
  { category: "Đề mẫu THPT", tex: "m_a^2 = \\frac{2(b^2 + c^2) - a^2}{4}" },
  { category: "Đề mẫu THPT", tex: "S_{\\triangle ABC} = \\frac{1}{2}ab\\sin C = pr = \\frac{abc}{4R}" },
  { category: "Đề mẫu THPT", tex: "y = ax^4 + bx^2 + c \\quad (a \\ne 0,\\; ab < 0)" },
  { category: "Đề mẫu THPT", tex: "x_{1,2} = \\pm\\sqrt{-\\frac{b}{2a}}" },
  { category: "Đề mẫu THPT", tex: "I = \\int_{0}^{1} x e^{2x}\\,dx = \\frac{e^2 + 1}{4}" },
  { category: "Đề mẫu THPT", tex: "I = \\int_{1}^{e} \\frac{\\ln^2 x}{x}\\,dx = \\frac{1}{3}" },
  { category: "Đề mẫu THPT", tex: "\\int \\frac{dx}{x^2 - a^2} = \\frac{1}{2a}\\ln\\left|\\frac{x - a}{x + a}\\right| + C" },
  { category: "Đề mẫu THPT", tex: "\\int \\frac{dx}{\\sqrt{a^2 - x^2}} = \\arcsin\\frac{x}{a} + C" },
  { category: "Đề mẫu THPT", tex: "\\int \\frac{dx}{x^2 + a^2} = \\frac{1}{a}\\arctan\\frac{x}{a} + C" },
  { category: "Đề mẫu THPT", tex: "\\int \\sqrt{x^2 + a}\\,dx = \\frac{x}{2}\\sqrt{x^2 + a} + \\frac{a}{2}\\ln\\left|x + \\sqrt{x^2 + a}\\right| + C" },
  { category: "Đề mẫu THPT", tex: "d(d_1, d_2) = \\frac{|[\\overrightarrow{u_1}, \\overrightarrow{u_2}] \\cdot \\overrightarrow{M_1M_2}|}{|[\\overrightarrow{u_1}, \\overrightarrow{u_2}]|}" },
  { category: "Đề mẫu THPT", tex: "\\sin(d, (P)) = \\frac{|\\overrightarrow{u}_d \\cdot \\overrightarrow{n}_{(P)}|}{|\\overrightarrow{u}_d|\\cdot|\\overrightarrow{n}_{(P)}|}" },
];

describe("MathType Equation.DSMT4 + MTEF v5 + Vector WMF + Converter Suite", () => {
  test("1. Bao phủ >180 công thức Toán toàn diện: 100% sinh OLE2 Equation.DSMT4, MTEF v5 và Vector WMF hợp lệ", () => {
    expect(COMPREHENSIVE_MATH_FORMULAS.length).toBeGreaterThanOrEqual(180);

    for (const [idx, item] of COMPREHENSIVE_MATH_FORMULAS.entries()) {
      const display = item.display ?? false;
      const bundle = texFormulaToMathtypeParts(item.tex, display);
      if (!bundle) {
        throw new Error(`Công thức #${idx + 1} (${item.category}) không chuyển được: ${item.tex}`);
      }

      const summary = validateMtefV5(bundle.mtef);
      expect(summary.version).toBe(5);
      expect(summary.inline).toBe(!display);

      const oleInfo = extractMtefFromOle(bundle.ole);
      expect(oleInfo.clsidHex).toBe("03ce020000000000c000000000000046");
      expect(oleInfo.progId).toBe("Equation.DSMT4");
      expect(oleInfo.streams).toEqual(["\x01Ole", "\x01CompObj", "\x03ObjInfo", "Equation Native"]);
      expect(Buffer.from(oleInfo.mtef).equals(Buffer.from(bundle.mtef))).toBe(true);

      expect(bundle.wmf.length).toBeGreaterThan(80);
      const dv = new DataView(bundle.wmf.buffer, bundle.wmf.byteOffset, bundle.wmf.byteLength);
      expect(dv.getUint32(0, true)).toBe(0x9ac6cdd7);
      expect(dv.getUint16(14, true)).toBe(2304);
      const wmfExtracted = extractMtefFromWmf(bundle.wmf);
      expect(wmfExtracted).not.toBeNull();
      expect(Buffer.from(wmfExtracted!.mtef).equals(Buffer.from(bundle.mtef))).toBe(true);
    }
  });

  test("2. Khớp chuẩn nhị phân 100% các đối tượng OLE & ảnh WMF trong đề mẫu MathType thật (khi truyền DE_MAU_DOCX_PATH)", () => {
    const samplePath = process.env.DE_MAU_DOCX_PATH ?? "";
    if (!samplePath || !existsSync(samplePath)) return;
    const raw = readFileSync(samplePath);
    const docxBytes = new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
    const inspection = inspectDocxFormulas(docxBytes);
    expect(inspection.existingMathtypeCount).toBe(160);
    expect(inspection.validExistingMtefCount).toBe(160);
    expect(inspection.legacyDsmt6Count).toBe(0);

    const files = unzipDocx(docxBytes);
    let totalWmf = 0;
    let wmfWithValidMtef = 0;
    for (const [name, data] of files) {
      if (name.startsWith("word/media/") && name.endsWith(".wmf")) {
        totalWmf += 1;
        const extracted = extractMtefFromWmf(data);
        expect(extracted).not.toBeNull();
        const validated = validateMtefV5(extracted!.mtef);
        expect(validated.version).toBe(5);
        wmfWithValidMtef += 1;
      }
    }
    expect(totalWmf).toBeGreaterThan(0);
    expect(wmfWithValidMtef).toBe(totalWmf);
  });

  test("3. Khứ hồi lớn: Xuất đề dạng Word Equation (OMML) & dạng TeX -> chuyển sạch 100% sang MathType Equation.DSMT4", () => {
    const sections: WordSection[] = [
      {
        title: "PHẦN I. Kiểm thử khứ hồi OMML và TeX sang MathType",
        rows: [
          {
            questionType: "multiple_choice",
            promptTex:
              "Cho hàm số $f(x) = \\frac{x^2 - \\sqrt[3]{2x+1}}{\\sqrt{x^2+4}}$ và tích phân $I = \\int_{0}^{\\frac{\\pi}{2}} \\frac{\\sin x}{1 + \\cos^2 x}\\,dx$. Hệ phương trình $$\\heva{2x + y = 5 \\\\ x^2 - y = 3}$$ có nghiệm thỏa $\\overrightarrow{AB} \\perp \\overrightarrow{CD}$ và $\\widehat{AOB} = 60^\\circ$ khi nào?",
            shownOptions: [
              "$x \\in [-1; 3)$",
              "$\\binom{2n}{n} = \\sum_{k=0}^{n} \\left(C_n^k\\right)^2$",
              "$\\lim_{x \\to 0^+} \\frac{\\ln(1+x)}{x} = 1$",
              "$\\det\\begin{pmatrix} 1 & 2 \\\\ 3 & 4 \\end{pmatrix} = -2$",
            ],
            answerText: "B",
            explanationTex:
              "Áp dụng khai triển nhị thức Newton với $\\text{điều kiện } n \\in \\mathbb{N}^*$ và $\\boxed{\\Delta = b^2 - 4ac > 0}$.",
          },
        ],
      },
    ];

    const packParts = (builder: ExamWordBuilder): Uint8Array => {
      const parts = builder.buildDocument(
        { title: "Đề kiểm thử khứ hồi", grade: "Lớp 12", durationMinutes: 90, versionCode: "101" },
        sections,
        true,
      );
      const enc = new TextEncoder();
      const map = new Map<string, Uint8Array>([
        ["[Content_Types].xml", enc.encode(parts.contentTypesXml)],
        ["_rels/.rels", enc.encode(parts.rootRelsXml)],
        ["word/document.xml", enc.encode(parts.documentXml)],
        ["word/_rels/document.xml.rels", enc.encode(parts.relsXmlFor(new Map()))],
        ["word/styles.xml", enc.encode(parts.stylesXml)],
      ]);
      for (const emb of parts.embeddings) map.set(emb.name, Buffer.from(emb.dataBase64, "base64"));
      for (const med of parts.mediaParts) map.set(med.name, Buffer.from(med.dataBase64, "base64"));
      return zipDocx(map);
    };

    const directBuilder = new ExamWordBuilder(new Map(), "mathtype");
    const directDocx = packParts(directBuilder);
    expect(directBuilder.texFallbackCount).toBe(0);
    expect(directBuilder.mathtypeCount).toBeGreaterThanOrEqual(10);
    const directInspect = inspectDocxFormulas(directDocx);
    expect(directInspect.existingMathtypeCount).toBe(directBuilder.mathtypeCount);
    expect(directInspect.validExistingMtefCount).toBe(directBuilder.mathtypeCount);

    const ommlBuilder = new ExamWordBuilder(new Map(), "omml");
    const ommlDocx = packParts(ommlBuilder);
    expect(ommlBuilder.ommlCount).toBeGreaterThanOrEqual(10);
    const fromOmml = convertDocxToMathtype(ommlDocx);
    expect(fromOmml.failedCount).toBe(0);
    expect(fromOmml.convertedOmmlCount).toBe(ommlBuilder.ommlCount);
    const afterOmmlInspect = inspectDocxFormulas(fromOmml.docxBytes);
    expect(afterOmmlInspect.ommlCount).toBe(0);
    expect(afterOmmlInspect.validExistingMtefCount).toBe(ommlBuilder.ommlCount);

    const texBuilder = new ExamWordBuilder(new Map(), "tex");
    const texDocx = packParts(texBuilder);
    const fromTex = convertDocxToMathtype(texDocx);
    expect(fromTex.failedCount).toBe(0);
    expect(fromTex.convertedTexCount).toBe(texBuilder.texCount);
    const afterTexInspect = inspectDocxFormulas(fromTex.docxBytes);
    expect(afterTexInspect.inlineTexCount).toBe(0);
    expect(afterTexInspect.validExistingMtefCount).toBe(texBuilder.texCount);
  });

  test("4. Xử lý chuẩn mã TeX bị Word cắt vụn qua nhiều thẻ <w:r> kèm proofErr/bookmark & luồng FAT lớn >= 4096B", () => {
    const fragmentedDocXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p>
      <w:r><w:t xml:space="preserve">Tính </w:t></w:r>
      <w:r><w:t>$\\frac{x^2</w:t></w:r>
      <w:proofErr w:type="spellStart"/>
      <w:r><w:t xml:space="preserve"> + 1}{</w:t></w:r>
      <w:bookmarkStart w:id="0" w:name="_GoBack"/>
      <w:r><w:t>\\sqrt{x + 3}}$</w:t></w:r>
      <w:bookmarkEnd w:id="0"/>
      <w:r><w:t xml:space="preserve"> và </w:t></w:r>
      <w:r><w:t>\\(\\int_0^1 e^x dx\\)</w:t></w:r>
    </w:p>
  </w:body>
</w:document>`;
    const relsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>`;
    const ctXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`;
    const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`;
    const enc = new TextEncoder();

    const inputZip = zipDocx(
      new Map([
        ["[Content_Types].xml", enc.encode(ctXml)],
        ["_rels/.rels", enc.encode(rootRels)],
        ["word/document.xml", enc.encode(fragmentedDocXml)],
        ["word/_rels/document.xml.rels", enc.encode(relsXml)],
      ]),
    );

    const converted = convertDocxToMathtype(inputZip);
    expect(converted.failedCount).toBe(0);
    expect(converted.convertedTexCount).toBe(2);
    const check = inspectDocxFormulas(converted.docxBytes);
    expect(check.existingMathtypeCount).toBe(2);
    expect(check.validExistingMtefCount).toBe(2);
    expect(check.inlineTexCount).toBe(0);

    const hugeMatrixRows = Array.from({ length: 14 }, (_, r) =>
      Array.from({ length: 10 }, (__, c) => `a_{${r + 1},${c + 1}}`).join(" & "),
    ).join(" \\\\ ");
    const hugeTex = `M = \\begin{pmatrix} ${hugeMatrixRows} \\end{pmatrix}`;
    const hugeBundle = texFormulaToMathtypeParts(hugeTex, true);
    expect(hugeBundle).not.toBeNull();
    expect(hugeBundle!.mtef.length).toBeGreaterThan(4096);
    const hugeOle = makeOle(wrapMtefAsEquationNative(hugeBundle!.mtef));
    const decodedHuge = extractMtefFromOle(hugeOle);
    expect(decodedHuge.progId).toBe("Equation.DSMT4");
    expect(Buffer.from(decodedHuge.mtef).equals(Buffer.from(hugeBundle!.mtef))).toBe(true);
    validateMtefV5(decodedHuge.mtef);
  });

  test("5. Cụm HTTP API /api/mathtype/* hoạt động chuẩn cho kết nối Web và Server", async () => {
    const allowAuth = async () => true;

    const statusReq = new Request("http://localhost:3000/api/mathtype/status");
    const statusRes = await handleMathtypeApi(statusReq, new URL(statusReq.url), "/api/mathtype/status", allowAuth);
    expect(statusRes.status).toBe(200);
    const statusJson = (await statusRes.json()) as { ok: boolean; engine: string; mtefVersion: number };
    expect(statusJson.ok).toBe(true);
    expect(statusJson.engine).toBe("Equation.DSMT4");
    expect(statusJson.mtefVersion).toBe(5);

    const texReq = new Request("http://localhost:3000/api/mathtype/tex-to-docx", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        title: "Đề kiểm thử API",
        filename: "api-test.docx",
        tex: "Cho $f(x) = \\int_0^x \\sqrt{t^2 + 1}\\,dt$ và $$\\heva{x + y = 3 \\\\ x - y = 1}$$",
      }),
    });
    const texRes = await handleMathtypeApi(texReq, new URL(texReq.url), "/api/mathtype/tex-to-docx", allowAuth);
    expect(texRes.status).toBe(200);
    const texJson = (await texRes.json()) as { ok: boolean; mathtypeCount: number; texFallbackCount: number; docxBase64: string };
    expect(texJson.ok).toBe(true);
    expect(texJson.mathtypeCount).toBe(2);
    expect(texJson.texFallbackCount).toBe(0);

    const inspectReq = new Request("http://localhost:3000/api/mathtype/inspect", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ filename: "api-test.docx", docxBase64: texJson.docxBase64 }),
    });
    const inspectRes = await handleMathtypeApi(inspectReq, new URL(inspectReq.url), "/api/mathtype/inspect", allowAuth);
    expect(inspectRes.status).toBe(200);
    const inspectJson = (await inspectRes.json()) as { existingMathtypeCount: number; validExistingMtefCount: number };
    expect(inspectJson.existingMathtypeCount).toBe(2);
    expect(inspectJson.validExistingMtefCount).toBe(2);

    const parsedOmml = ommlXmlToTex(
      `<m:oMath><m:nary><m:naryPr><m:chr m:val="∫"/></m:naryPr><m:sub><m:r><m:t>0</m:t></m:r></m:sub><m:sup><m:r><m:t>1</m:t></m:r></m:sup><m:e><m:f><m:num><m:r><m:t>1</m:t></m:r></m:num><m:den><m:rad><m:radPr><m:degHide m:val="1"/></m:radPr><m:deg/><m:e><m:r><m:t>x+1</m:t></m:r></m:e></m:rad></m:den></m:f></m:e></m:nary></m:oMath>`,
    );
    expect(parsedOmml).toContain("\\int");
    expect(parsedOmml).toContain("\\frac");
    expect(parsedOmml).toContain("\\sqrt");
  });

  test("6. Bộ dàn trang Vector WMF chuẩn cộng đồng Times+Symbol 12pt, khoảng trắng dấu phẩy MTEF & khử dấu chấm kép phương án", () => {
    expect(sanitizeOptionPunctuation("$d = -9.$.")).toBe("$d = -9$.");
    expect(sanitizeOptionPunctuation("$d = -9$..")).toBe("$d = -9$.");
    expect(sanitizeOptionPunctuation("$d = -9..$.")).toBe("$d = -9$.");
    expect(sanitizeOptionPunctuation("720..")).toBe("720.");
    expect(sanitizeOptionPunctuation("$1, 2, ...$.")).toBe("$1, 2, ...$.");
    expect(sanitizeOptionPunctuation("$u_n = n^2$.")).toBe("$u_n = n^2$.");

    const listComma = texFormulaToMathtypeParts("u_1 = -2, u_2 = 7", false)!;
    expect(listComma).not.toBeNull();
    expect(Buffer.from(listComma.mtef).includes(Buffer.from([0x02, 0x00, 0x82, 0xa0, 0x00]))).toBe(true);

    const decComma = texFormulaToMathtypeParts("0,15 + 7,5t", false)!;
    expect(decComma).not.toBeNull();
    expect(Buffer.from(decComma.mtef).includes(Buffer.from([0x02, 0x00, 0x82, 0xa0, 0x00]))).toBe(false);

    const subComma = texFormulaToMathtypeParts("x_{1,2} = \\alpha_{i,j}", false)!;
    expect(subComma).not.toBeNull();
    expect(Buffer.from(subComma.mtef).includes(Buffer.from([0x02, 0x00, 0x82, 0xa0, 0x00]))).toBe(false);

    const plain = texFormulaToMathtypeParts("Ox", false)!;
    const frac = texFormulaToMathtypeParts("u_n = \\frac{2n+1}{n-1}", false)!;
    const parenPlain = texFormulaToMathtypeParts("(u)", false)!;
    const parenSub = texFormulaToMathtypeParts("(u_n)", false)!;

    expect(frac.heightPt).toBeGreaterThan(26);
    expect(frac.depthPt).toBeGreaterThan(9.5);
    expect(parenSub.heightPt).toBeGreaterThan(parenPlain.heightPt + 1.5);

    const wmfPlain = extractMtefFromWmf(plain.wmf)!;
    expect(Math.abs(wmfPlain.baselinePt - plain.depthPt)).toBeLessThan(0.1);
    const wmfFrac = extractMtefFromWmf(frac.wmf)!;
    expect(Math.abs(wmfFrac.baselinePt - frac.depthPt)).toBeLessThan(0.1);
  });
});
