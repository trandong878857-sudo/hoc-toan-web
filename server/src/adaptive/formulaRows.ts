// Bảng liệt kê từng dòng công thức có nhãn tiếng Việt đối chiếu rõ ràng cho toàn bộ 79 thẻ công thức.
// Tránh viết dồn nhiều công thức nối bằng dấu ";" gây khó đọc và tràn mép phải trên điện thoại.

export interface FormulaRow {
  label: string;
  tex: string;
}

export const FORMULA_ROWS_BY_SLUG: Record<string, FormulaRow[]> = {
  // ===== LỚP 10 =====
  "10-1-phu-dinh-menh-de-luong-tu": [
    { label: "Phủ định mệnh đề với mọi ($\\forall$):", tex: "$\\overline{\\forall x \\in X,\\ P(x)} \\equiv \\exists x \\in X,\\ \\overline{P(x)}$" },
    { label: "Phủ định mệnh đề tồn tại ($\\exists$):", tex: "$\\overline{\\exists x \\in X,\\ P(x)} \\equiv \\forall x \\in X,\\ \\overline{P(x)}$" },
  ],
  "10-2-so-phan-tu-hop-hai-tap-hop": [
    { label: "Số phần tử của hợp hai tập hữu hạn:", tex: "$n(A \\cup B) = n(A) + n(B) - n(A \\cap B)$" },
  ],
  "10-4-cuc-tri-bieu-thuc-bac-nhat-mien-da-giac": [
    { label: "Vị trí đạt GTLN / GTNN:", tex: "$F(x;y) = ax + by$ đạt GTLN và GTNN tại một trong các đỉnh của miền đa giác nghiệm." },
  ],
  "10-5-gia-tri-luong-giac-hai-goc-bu-nhau": [
    { label: "Sin hai góc bù nhau (giữ nguyên dấu):", tex: "$\\sin(180^\\circ - \\alpha) = \\sin\\alpha$" },
    { label: "Cosin hai góc bù nhau (đổi dấu):", tex: "$\\cos(180^\\circ - \\alpha) = -\\cos\\alpha$" },
    { label: "Tang & Cotang hai góc bù nhau:", tex: "$\\tan(180^\\circ - \\alpha) = -\\tan\\alpha,\\quad \\cot(180^\\circ - \\alpha) = -\\cot\\alpha$" },
  ],
  "10-6-dinh-ly-cosin-va-sin-tam-giac": [
    { label: "Định lý Cosin:", tex: "$a^2 = b^2 + c^2 - 2bc\\cos A$" },
    { label: "Định lý Sin ($R$ là bán kính ngoại tiếp):", tex: "$\\dfrac{a}{\\sin A} = \\dfrac{b}{\\sin B} = \\dfrac{c}{\\sin C} = 2R$" },
  ],
  "10-6-dien-tich-tam-giac-heron-va-tam-giac-deu": [
    { label: "Các công thức diện tích $\\triangle ABC$:", tex: "$S = \\dfrac{1}{2}bc\\sin A = \\dfrac{abc}{4R} = pr = \\sqrt{p(p-a)(p-b)(p-c)}$" },
    { label: "Tam giác đều cạnh $a$:", tex: "$S = \\dfrac{a^2\\sqrt{3}}{4},\\quad h = \\dfrac{a\\sqrt{3}}{2}$" },
  ],
  "10-10-trung-diem-trong-tam-vecto-oxy": [
    { label: "Tọa độ vectơ $\\overrightarrow{AB}$:", tex: "$\\overrightarrow{AB} = (x_B - x_A;\\ y_B - y_A)$" },
    { label: "Trung điểm $I$ của đoạn $AB$:", tex: "$I = \\left(\\dfrac{x_A+x_B}{2};\\ \\dfrac{y_A+y_B}{2}\\right)$" },
    { label: "Trọng tâm $G$ của $\\triangle ABC$:", tex: "$G = \\left(\\dfrac{x_A+x_B+x_C}{3};\\ \\dfrac{y_A+y_B+y_C}{3}\\right)$" },
  ],
  "10-11-tich-vo-huong-va-goc-hai-vecto": [
    { label: "Tích vô hướng hai vectơ:", tex: "$\\vec{a}\\cdot\\vec{b} = x_1x_2 + y_1y_2$" },
    { label: "Góc giữa hai vectơ khác $\\vec{0}$:", tex: "$\\cos(\\vec{a},\\vec{b}) = \\dfrac{x_1x_2 + y_1y_2}{\\sqrt{x_1^2+y_1^2}\\cdot\\sqrt{x_2^2+y_2^2}}$" },
  ],
  "10-13-so-trung-binh-trung-vi-mot-khong-ghep-nhom": [
    { label: "Số trung bình cộng:", tex: "$\\overline{x} = \\dfrac{x_1 + x_2 + \\cdots + x_n}{n}$" },
    { label: "Trung vị $M_e = Q_2$ (sau khi sắp không giảm):", tex: "Số chính giữa ($n$ lẻ) hoặc trung bình cộng 2 số giữa ($n$ chẵn)" },
  ],
  "10-14-khoang-tu-phan-vi-va-gia-tri-ngoai-le": [
    { label: "Khoảng tứ phân vị:", tex: "$\\Delta_Q = Q_3 - Q_1$" },
    { label: "Ngưỡng giá trị ngoại lệ (bất thường):", tex: "$x > Q_3 + 1{,}5\\Delta_Q$ hoặc $x < Q_1 - 1{,}5\\Delta_Q$" },
  ],
  "10-16-dinh-parabol-ham-bac-hai": [
    { label: "Tọa độ đỉnh $I$ của Parabol $y = ax^2 + bx + c\\ (a \\neq 0)$:", tex: "$I\\left(-\\dfrac{b}{2a};\\ -\\dfrac{\\Delta}{4a}\\right)$" },
    { label: "Trục đối xứng:", tex: "$x = -\\dfrac{b}{2a}$" },
  ],
  "10-17-tam-thuc-bac-hai-khong-doi-dau-tham-so-m": [
    { label: "Luôn dương trên $\\mathbb{R}$ ($ax^2+bx+c > 0,\\ \\forall x\\in\\mathbb{R}$):", tex: "$\\begin{cases}a > 0\\\\ \\Delta < 0\\end{cases}$" },
    { label: "Không âm trên $\\mathbb{R}$ ($ax^2+bx+c \\ge 0,\\ \\forall x\\in\\mathbb{R}$):", tex: "$\\begin{cases}a > 0\\\\ \\Delta \\le 0\\end{cases}$" },
  ],
  "10-17-viet-va-so-sanh-nghiem-bac-hai-voi-alpha": [
    { label: "Định lý Vi-ét ($ax^2 + bx + c = 0$):", tex: "$x_1 + x_2 = -\\dfrac{b}{a},\\quad x_1 x_2 = \\dfrac{c}{a}$" },
    { label: "Số $\\alpha$ nằm giữa hai nghiệm ($x_1 < \\alpha < x_2$):", tex: "$a \\cdot f(\\alpha) < 0$" },
  ],
  "10-18-phuong-trinh-chua-can-thuc": [
    { label: "Dạng $\\sqrt{A} = B$:", tex: "$\\sqrt{A} = B \\Leftrightarrow \\begin{cases}B \\ge 0\\\\ A = B^2\\end{cases}$" },
    { label: "Dạng $\\sqrt{A} = \\sqrt{B}$:", tex: "$\\sqrt{A} = \\sqrt{B} \\Leftrightarrow \\begin{cases}B \\ge 0\\ (\\text{hoặc } A \\ge 0)\\\\ A = B\\end{cases}$" },
  ],
  "10-19-doi-vtcp-vtpt-phuong-trinh-duong-thang-oxy": [
    { label: "Chuyển đổi VTPT $\\leftrightarrow$ VTCP:", tex: "$\\vec{n}=(a;b) \\leftrightarrow \\vec{u}=(-b;a)$ hoặc $(b;-a)$" },
    { label: "Phương trình tổng quát:", tex: "$a(x-x_0) + b(y-y_0) = 0$" },
    { label: "Phương trình tham số:", tex: "$\\begin{cases}x = x_0 + u_1 t\\\\ y = y_0 + u_2 t\\end{cases}$" },
  ],
  "10-20-khoang-cach-va-goc-duong-thang-oxy": [
    { label: "Khoảng cách từ điểm $M_0(x_0;y_0)$ đến $\\Delta$:", tex: "$d(M_0,\\Delta) = \\dfrac{|ax_0 + by_0 + c|}{\\sqrt{a^2+b^2}}$" },
    { label: "Góc giữa hai đường thẳng $\\Delta_1, \\Delta_2$:", tex: "$\\cos(\\Delta_1,\\Delta_2) = \\dfrac{|a_1a_2 + b_1b_2|}{\\sqrt{a_1^2+b_1^2}\\sqrt{a_2^2+b_2^2}}$" },
  ],
  "10-21-phuong-trinh-duong-tron-oxy": [
    { label: "Dạng chính tắc tâm $I(a;b)$, bán kính $R$:", tex: "$(x-a)^2 + (y-b)^2 = R^2$" },
    { label: "Dạng khai triển & điều kiện bán kính:", tex: "$x^2 + y^2 - 2ax - 2by + c = 0$ với $a^2 + b^2 - c > 0,\\ R = \\sqrt{a^2+b^2-c}$" },
  ],
  "10-22-ba-duong-conic-elip-hypebol-parabol": [
    { label: "Elip (tiêu cự $2c$ với $c^2 = a^2 - b^2$):", tex: "$\\dfrac{x^2}{a^2} + \\dfrac{y^2}{b^2} = 1$" },
    { label: "Hypebol (tiêu cự $2c$ với $c^2 = a^2 + b^2$):", tex: "$\\dfrac{x^2}{a^2} - \\dfrac{y^2}{b^2} = 1$" },
    { label: "Parabol (tiêu điểm $F$):", tex: "$y^2 = 2px,\\quad F\\left(\\dfrac{p}{2};\\ 0\\right)$" },
  ],
  "10-23-quy-tac-cong-va-quy-tac-nhan": [
    { label: "Quy tắc Cộng (chia Trường hợp độc lập — xong ngay việc):", tex: "$m + n$ cách" },
    { label: "Quy tắc Nhân (chia Công đoạn liên tiếp — phải làm đủ các bước):", tex: "$m \\times n$ cách" },
  ],
  "10-24-hoan-vi-chinh-hop-to-hop": [
    { label: "Hoán vị $n$ phần tử:", tex: "$P_n = n!$" },
    { label: "Chỉnh hợp chập $k$ của $n$ (có thứ tự):", tex: "$A_n^k = \\dfrac{n!}{(n-k)!}$" },
    { label: "Tổ hợp chập $k$ của $n$ (không thứ tự):", tex: "$C_n^k = \\dfrac{n!}{k!(n-k)!}$" },
  ],
  "10-25-nhi-thuc-newton-so-hang-tong-quat": [
    { label: "Khai triển Nhị thức Newton:", tex: "$(a+b)^n = C_n^0 a^n + C_n^1 a^{n-1} b + \\cdots + C_n^n b^n$" },
    { label: "Số hạng tổng quát thứ $k+1$:", tex: "$T_{k+1} = C_n^k a^{n-k} b^k$" },
    { label: "Tổng các hệ số tổ hợp:", tex: "$C_n^0 + C_n^1 + \\cdots + C_n^n = 2^n$" },
  ],
  "10-26-xac-suat-co-dien-va-bien-co-doi": [
    { label: "Xác suất cổ điển của biến cố $A$:", tex: "$P(A) = \\dfrac{n(A)}{n(\\Omega)}$" },
    { label: "Quy tắc biến cố đối:", tex: "$P(\\overline{A}) = 1 - P(A)$" },
  ],

  // ===== LỚP 11 =====
  "11-1-do-dai-cung-tron-va-cung-lien-ket-luong-giac": [
    { label: "Đổi Độ sang Radian:", tex: "$\\alpha\\text{ (rad)} = \\dfrac{a^\\circ \\cdot \\pi}{180^\\circ}$" },
    { label: "Độ dài cung tròn bán kính $R$ ($\\alpha$ tính bằng rad):", tex: "$l = R\\alpha$" },
    { label: "Hệ thức lượng giác cơ bản:", tex: "$\\sin^2 x + \\cos^2 x = 1,\\quad 1 + \\tan^2 x = \\dfrac{1}{\\cos^2 x}$" },
  ],
  "11-2-cong-thuc-nhan-doi-va-ha-bac-luong-giac": [
    { label: "Công thức nhân đôi $\\sin 2x$:", tex: "$\\sin 2x = 2\\sin x\\cos x$" },
    { label: "Công thức nhân đôi $\\cos 2x$:", tex: "$\\cos 2x = 2\\cos^2 x - 1 = 1 - 2\\sin^2 x$" },
    { label: "Công thức hạ bậc:", tex: "$\\cos^2 x = \\dfrac{1+\\cos 2x}{2},\\quad \\sin^2 x = \\dfrac{1-\\cos 2x}{2}$" },
  ],
  "11-3-chu-ky-va-tap-gia-tri-ham-so-luong-giac": [
    { label: "Tập giá trị $\\sin, \\cos$:", tex: "$-1 \\le \\sin u,\\ \\cos u \\le 1$" },
    { label: "Chu kỳ hàm $\\sin(\\omega x+\\varphi),\\ \\cos(\\omega x+\\varphi)$:", tex: "$T = \\dfrac{2\\pi}{|\\omega|}$" },
    { label: "Chu kỳ hàm $\\tan(\\omega x+\\varphi),\\ \\cot(\\omega x+\\varphi)$:", tex: "$T = \\dfrac{\\pi}{|\\omega|}$" },
  ],
  "11-4-nghiem-pt-luong-giac-co-ban": [
    { label: "Phương trình $\\sin x = \\sin\\alpha$:", tex: "$\\left[\\begin{array}{l}x = \\alpha + k2\\pi\\\\ x = \\pi - \\alpha + k2\\pi\\end{array}\\right.\\ (k\\in\\mathbb{Z})$" },
    { label: "Phương trình $\\cos x = \\cos\\alpha$:", tex: "$x = \\pm\\alpha + k2\\pi\\ (k\\in\\mathbb{Z})$" },
    { label: "Phương trình $\\tan x = \\tan\\alpha$:", tex: "$x = \\alpha + k\\pi\\ (k\\in\\mathbb{Z})$" },
  ],
  "11-4-dieu-kien-co-nghiem-asin-bcos-tham-so-m": [
    { label: "Điều kiện có nghiệm của $a\\sin x + b\\cos x = c$:", tex: "$a^2 + b^2 \\ge c^2$" },
    { label: "Tập giá trị (GTLN – GTNN):", tex: "$-\\sqrt{a^2+b^2} \\le a\\sin x + b\\cos x \\le \\sqrt{a^2+b^2}$" },
  ],
  "11-6-cap-so-cong": [
    { label: "Số hạng tổng quát:", tex: "$u_n = u_1 + (n - 1)d$" },
    { label: "Tính chất trung bình cộng ($k \\ge 2$):", tex: "$u_k = \\dfrac{u_{k-1} + u_{k+1}}{2}$" },
    { label: "Tổng $n$ số hạng đầu:", tex: "$S_n = \\dfrac{n(u_1 + u_n)}{2} = \\dfrac{n[2u_1 + (n - 1)d]}{2}$" },
  ],
  "11-7-cap-so-nhan-va-lui-vo-han": [
    { label: "Số hạng tổng quát:", tex: "$u_n = u_1 \\cdot q^{n-1}$" },
    { label: "Tổng $n$ số hạng đầu ($q \\neq 1$):", tex: "$S_n = u_1 \\cdot \\dfrac{1 - q^n}{1 - q}$" },
    { label: "Tổng CSN lùi vô hạn ($|q| < 1$):", tex: "$S = u_1 + u_2 + \\cdots = \\dfrac{u_1}{1 - q}$" },
  ],
  "11-9-tu-phan-vi-va-mot-mau-ghep-nhom": [
    { label: "Tứ phân vị thứ $k$ ($Q_1, Q_2, Q_3$):", tex: "$Q_k = u_m + \\dfrac{\\frac{kn}{4} - C}{n_m}\\cdot(u_{m+1}-u_m)\\ (k=1,2,3)$" },
    { label: "Mốt của mẫu ghép nhóm ($M_o$):", tex: "$M_o = u_m + \\dfrac{n_m - n_{m-1}}{(n_m - n_{m-1}) + (n_m - n_{m+1})}\\cdot(u_{m+1}-u_m)$" },
  ],
  "11-13-dinh-ly-talet-va-thiet-dien-song-song": [
    { label: "Giao tuyến khi có đường thẳng song song mặt phẳng:", tex: "$\\begin{cases}d \\parallel (P),\\ d \\subset (Q)\\\\ (P) \\cap (Q) = \\Delta\\end{cases} \\Rightarrow \\Delta \\parallel d$" },
    { label: "Mặt phẳng thứ ba cắt hai mặt phẳng song song:", tex: "$(P) \\parallel (Q),\\ (R)\\cap(P)=a,\\ (R)\\cap(Q)=b \\Rightarrow a \\parallel b$" },
  ],
  "11-15-16-gioi-han-day-so-ham-so-nhan-lien-hop": [
    { label: "Giới hạn dãy lũy thừa & giới hạn lượng giác:", tex: "$|q|<1 \\Rightarrow \\lim q^n = 0;\\quad \\lim_{x\\to 0}\\dfrac{\\sin x}{x} = 1$" },
    { label: "Nhân liên hợp căn bậc hai:", tex: "$\\sqrt{A}-\\sqrt{B} = \\dfrac{A-B}{\\sqrt{A}+\\sqrt{B}}$" },
    { label: "Nhân liên hợp căn bậc ba:", tex: "$\\sqrt[3]{A}-\\sqrt[3]{B} = \\dfrac{A-B}{\\sqrt[3]{A^2}+\\sqrt[3]{AB}+\\sqrt[3]{B^2}}$" },
  ],
  "11-17-dieu-kien-ham-so-lien-tuc-tham-so-m": [
    { label: "Điều kiện hàm số liên tục tại $x_0$:", tex: "$\\lim_{x \\to x_0^+} f(x) = \\lim_{x \\to x_0^-} f(x) = f(x_0)$" },
  ],
  "11-18-quy-tac-luy-thua-so-mu-thuc-va-dkxd": [
    { label: "Phép toán lũy thừa ($a > 0$):", tex: "$a^m\\cdot a^n = a^{m+n},\\quad \\dfrac{a^m}{a^n}=a^{m-n},\\quad \\sqrt[n]{a^m} = a^{m/n}$" },
    { label: "Điều kiện xác định hàm $y = [u(x)]^\\alpha$:", tex: "$\\alpha\\in\\mathbb{Z}^+ \\to u$ tùy ý; $\\alpha\\in\\mathbb{Z}^- \\cup\\{0\\} \\to u\\neq 0$; $\\alpha\\notin\\mathbb{Z} \\to u > 0$" },
  ],
  "11-19-quy-tac-logarit-va-doi-co-so": [
    { label: "Lôgarit của tích & đưa số mũ ra ngoài:", tex: "$\\log_a(xy)=\\log_a x+\\log_a y,\\quad \\log_{a^\\alpha} b^\\beta = \\dfrac{\\beta}{\\alpha}\\log_a b$" },
    { label: "Công thức đổi cơ số:", tex: "$\\log_a b = \\dfrac{\\log_c b}{\\log_c a} = \\dfrac{1}{\\log_b a}$" },
    { label: "Tính chất hoán vị lũy thừa – lôgarit:", tex: "$a^{\\log_b c} = c^{\\log_b a}$" },
  ],
  "11-20-meo-nhan-dang-do-thi-mu-logarit": [
    { label: "Hàm số mũ $y = a^x$:", tex: "Đồ thị nằm hẳn phía TRÊN trục $Ox$, luôn đi qua $(0; 1)$" },
    { label: "Hàm số lôgarit $y = \\log_a x$:", tex: "Đồ thị nằm hẳn bên PHẢI trục $Oy$, luôn đi qua $(1; 0)$" },
  ],
  "11-20-cong-thuc-lai-kep-va-vay-tra-gop": [
    { label: "Lãi kép gửi 1 lần ($A$ vốn, lãi suất $r$, $n$ kỳ):", tex: "$T = A(1+r)^n$" },
    { label: "Gửi đều $A$ vào đầu mỗi kỳ:", tex: "$T = \\dfrac{A}{r}(1+r)\\left[(1+r)^n - 1\\right]$" },
    { label: "Số tiền trả góp đều $m$ mỗi kỳ:", tex: "$m = \\dfrac{A\\cdot r(1+r)^n}{(1+r)^n - 1}$" },
  ],
  "11-21-bpt-mu-logarit-dao-chieu-co-so": [
    { label: "Bất phương trình Mũ ($a > 0, a \\neq 1$):", tex: "$a^{f(x)} > a^{g(x)} \\Leftrightarrow (a-1)[f(x)-g(x)] > 0$" },
    { label: "Bất phương trình Lôgarit (luôn nhớ ĐKXĐ):", tex: "$\\log_a f(x) > \\log_a g(x) \\Leftrightarrow \\begin{cases}f(x)>0,\\ g(x)>0\\\\ (a-1)[f(x)-g(x)] > 0\\end{cases}$" },
  ],
  "11-24-goc-duong-thang-va-mat-phang-khong-gian": [
    { label: "Định nghĩa góc $(d, (P))$ ($d'$ là hình chiếu vuông góc):", tex: "$(d,(P)) = (d, d') \\in [0^\\circ; 90^\\circ]$" },
    { label: "Công thức tính nhanh ($I = d\\cap(P),\\ MH \\perp (P)$):", tex: "$\\sin(d,(P)) = \\dfrac{MH}{MI}$" },
  ],
  "11-24-25-goc-nhi-dien-va-dien-tich-hinh-chieu": [
    { label: "Góc giữa đường thẳng và mặt phẳng:", tex: "$\\sin\\widehat{(d,(P))} = \\dfrac{d(M,(P))}{IM}$" },
    { label: "Góc nhị diện $[P, d, Q]$ ($Ox\\subset P, Oy\\subset Q, \\perp d$):", tex: "$[P,d,Q] = \\widehat{(Ox,Oy)} \\in [0^\\circ;180^\\circ]$" },
    { label: "Diện tích hình chiếu vuông góc:", tex: "$S' = S\\cdot\\cos\\varphi$" },
  ],
  "11-26-doi-diem-tinh-khoang-cach-khong-gian": [
    { label: "Trường hợp đường thẳng song song mặt phẳng:", tex: "$AB \\parallel (P) \\Rightarrow d(A,(P)) = d(B,(P))$" },
    { label: "Trường hợp đường thẳng cắt mặt phẳng tại $I$:", tex: "$AB \\cap (P) = I \\Rightarrow \\dfrac{d(A,(P))}{d(B,(P))} = \\dfrac{IA}{IB}$" },
  ],
  "11-27-the-tich-chop-lang-tru-chop-cut-tu-dien-vuong": [
    { label: "Khối chóp & Khối lăng trụ:", tex: "$V_{\\text{chóp}} = \\dfrac{1}{3}Bh,\\quad V_{\\text{lăng trụ}} = Bh$" },
    { label: "Khối chóp cụt đều:", tex: "$V_{\\text{chóp cụt}} = \\dfrac{h}{3}\\left(B + \\sqrt{BB'} + B'\\right)$" },
    { label: "Tứ diện vuông ($OA, OB, OC$ đôi một vuông góc):", tex: "$V = \\dfrac{1}{6}abc,\\quad \\dfrac{1}{h^2}=\\dfrac{1}{a^2}+\\dfrac{1}{b^2}+\\dfrac{1}{c^2}$" },
  ],
  "11-27-non-tru-cau": [
    { label: "Hình Nón ($l^2 = r^2 + h^2$):", tex: "$S_{xq}=\\pi rl,\\quad V=\\dfrac{1}{3}\\pi r^2h$" },
    { label: "Hình Trụ:", tex: "$S_{xq}=2\\pi rh,\\quad V=\\pi r^2h$" },
    { label: "Mặt Cầu bán kính $R$:", tex: "$S=4\\pi R^2,\\quad V=\\dfrac{4}{3}\\pi R^3$" },
  ],
  "11-27-ti-so-the-tich-simson-chop-lang-tru-hop": [
    { label: "Chóp tam giác (Định lý Simson):", tex: "$\\dfrac{V_{S.A'B'C'}}{V_{S.ABC}} = \\dfrac{SA'}{SA}\\cdot\\dfrac{SB'}{SB}\\cdot\\dfrac{SC'}{SC}$" },
    { label: "Chóp đáy hình bình hành ($x=\\frac{SM}{SA},\\dots$):", tex: "$\\dfrac{1}{x}+\\dfrac{1}{z}=\\dfrac{1}{y}+\\dfrac{1}{t},\\quad \\dfrac{V'}{V}=\\dfrac{xyzt}{4}\\left(\\dfrac{1}{x}+\\dfrac{1}{y}+\\dfrac{1}{z}+\\dfrac{1}{t}\\right)$" },
    { label: "Lăng trụ tam giác:", tex: "$\\dfrac{V'}{V}=\\dfrac{x+y+z}{3}$" },
  ],
  "11-30-quy-tac-cong-va-nhan-xac-suat": [
    { label: "Công thức cộng xác suất tổng quát:", tex: "$P(A \\cup B) = P(A) + P(B) - P(A \\cap B)$" },
    { label: "Quy tắc nhân hai biến cố độc lập:", tex: "$A, B \\text{ độc lập } \\Rightarrow P(A \\cap B) = P(A)\\cdot P(B)$" },
  ],
  "11-31-y-nghia-vat-ly-dao-ham-va-tiep-tuyen": [
    { label: "Vận tốc & Gia tốc tức thời:", tex: "$v(t) = s'(t),\\quad a(t) = v'(t) = s''(t)$" },
    { label: "Phương trình tiếp tuyến tại $M(x_0; f(x_0))$:", tex: "$y = f'(x_0)(x - x_0) + f(x_0)$" },
  ],
  "11-32-bang-dao-ham-ham-hop-va-phan-thuc-nhanh": [
    { label: "Đạo hàm căn thức & hàm mũ hợp:", tex: "$(\\sqrt{u})' = \\dfrac{u'}{2\\sqrt{u}},\\quad (a^u)' = u'a^u\\ln a$" },
    { label: "Đạo hàm lôgarit hợp:", tex: "$(\\log_a u)' = \\dfrac{u'}{u\\ln a}$" },
    { label: "Đạo hàm nhanh phân thức bậc 1/1:", tex: "$\\left(\\dfrac{ax+b}{cx+d}\\right)' = \\dfrac{ad-bc}{(cx+d)^2}$" },
  ],
  "11-33-dao-ham-cap-hai": [
    { label: "Định nghĩa đạo hàm cấp hai:", tex: "$f''(x) = [f'(x)]'$" },
    { label: "Gia tốc dao động điều hòa $x(t) = A\\cos(\\omega t + \\varphi)$:", tex: "$a(t) = x''(t) = -\\omega^2 A\\cos(\\omega t + \\varphi) = -\\omega^2 x(t)$" },
  ],

  // ===== LỚP 12 =====
  "12-1-don-dieu-va-cuc-tri-co-ban": [
    { label: "Điều kiện đồng biến trên khoảng $K$:", tex: "$f'(x) \\ge 0,\\ \\forall x\\in K$ ($f'=0$ tại hữu hạn điểm) $\\Rightarrow f \\nearrow$ trên $K$" },
    { label: "Dấu hiệu nhận biết điểm cực đại:", tex: "$f'(x)$ đổi dấu từ $+$ sang $-$ qua $x_0 \\Rightarrow x_0$ là điểm cực đại" },
  ],
  "12-1-don-dieu-bac-ba-tham-so-m": [
    { label: "Đồng biến trên $\\mathbb{R}$ ($y=ax^3+bx^2+cx+d$, xét riêng $a=0$):", tex: "$\\begin{cases}a > 0\\\\ b^2 - 3ac \\le 0\\end{cases}$" },
    { label: "Đồng biến trên khoảng $K$:", tex: "$y' \\ge 0,\\ \\forall x\\in K$ (ưu tiên cô lập $m$ nếu bậc nhất theo $m$)" },
  ],
  "12-1-don-dieu-phan-thuc-bac-1-1-tren-khoang-k-tham-so-m": [
    { label: "Đồng biến trên khoảng $K$ ($y = \\dfrac{ax+b}{cx+d},\\ c\\neq 0$):", tex: "$\\begin{cases}ad - bc > 0\\\\ -\\dfrac{d}{c} \\notin K\\end{cases}$" },
  ],
  "12-1-cuc-tri-bac-ba-va-duong-thang-qua-2-cuc-tri-phan-thuc": [
    { label: "Hàm bậc 3 có 2 điểm cực trị:", tex: "$a \\neq 0$ và $b^2 - 3ac > 0$" },
    { label: "Đường thẳng qua 2 cực trị hàm $y=\\dfrac{ax^2+bx+c}{mx+n}$:", tex: "$y = \\dfrac{(ax^2+bx+c)'}{(mx+n)'} = \\dfrac{2ax+b}{m}$" },
  ],
  "12-1-tam-giac-3-cuc-tri-ham-trung-phuong-tham-so-m": [
    { label: "Điều kiện có 3 điểm cực trị ($y = ax^4 + bx^2 + c$):", tex: "$a \\cdot b < 0$" },
    { label: "Tam giác 3 cực trị vuông cân / đều:", tex: "Vuông cân $\\Leftrightarrow 8a + b^3 = 0$; Đều $\\Leftrightarrow 24a + b^3 = 0$" },
    { label: "Diện tích tam giác 3 cực trị:", tex: "$S_{ABC} = \\sqrt{-\\dfrac{b^5}{32a^3}}$" },
  ],
  "12-2-gtln-gtnn-tren-doan-va-ham-tri-tuyet-doi-tham-so-m": [
    { label: "GTLN hàm $|f(x) + m|$ (đặt $M = \\max_{[a;b]} f,\\ N = \\min_{[a;b]} f$):", tex: "$\\max_{[a;b]} |f(x) + m| = \\max\\{|M+m|,\\ |N+m|\\} \\ge \\dfrac{M - N}{2}$" },
  ],
  "12-3-tiem-can-dung-ngang-xien": [
    { label: "Tiệm cận đứng $x = x_0$:", tex: "$\\lim_{x\\to x_0^+} y = \\pm\\infty$ hoặc $\\lim_{x\\to x_0^-} y = \\pm\\infty$" },
    { label: "Tiệm cận ngang $y = y_0$:", tex: "$\\lim_{x\\to +\\infty} y = y_0$ hoặc $\\lim_{x\\to -\\infty} y = y_0$" },
    { label: "Tiệm cận xiên $y = ax + b$ ($a \\neq 0$):", tex: "$a = \\lim_{x\\to\\pm\\infty}\\dfrac{f(x)}{x},\\quad b = \\lim_{x\\to\\pm\\infty}[f(x)-ax]$" },
  ],
  "12-4-xet-dau-he-so-do-thi-bac-ba-va-phan-thuc": [
    { label: "Hàm bậc 3 ($y = ax^3+bx^2+cx+d$):", tex: "Nhánh phải lên $\\Rightarrow a>0$; cắt $Oy \\Rightarrow d$; $x_1+x_2=-\\dfrac{2b}{3a},\\ x_1x_2=\\dfrac{c}{3a}$" },
    { label: "Hàm bậc 1/1 ($y = \\dfrac{ax+b}{cx+d}$):", tex: "TCĐ $x=-\\dfrac{d}{c}$, TCN $y=\\dfrac{a}{c}$, giao $Oy$ tại $\\dfrac{b}{d}$" },
  ],
  "12-4-phep-bien-doi-do-thi-tri-tuyet-doi": [
    { label: "Đồ thị $y = |f(x)|$ (giữ trên $Ox$, lật dưới $Ox$ lên):", tex: "Số cực trị $= m + n$ ($m$: cực trị của $f$; $n$: nghiệm đơn/bội lẻ của $f(x)=0$)" },
    { label: "Đồ thị $y = f(|x|)$ (giữ phải $Oy$, đối xứng qua $Oy$):", tex: "Số cực trị $= 2k + 1$ ($k$: số điểm cực trị dương của $f$)" },
  ],
  "12-5-chu-trinh-euler-hamilton-va-dijkstra": [
    { label: "Chu trình & Đường đi Euler (qua mọi CẠNH đúng 1 lần):", tex: "Chu trình $\\Leftrightarrow$ mọi đỉnh bậc chẵn; Đường đi $\\Leftrightarrow$ có $0$ hoặc $2$ đỉnh bậc lẻ" },
    { label: "Chu trình Hamilton:", tex: "Đi qua mọi ĐỈNH của đồ thị đúng 1 lần rồi quay về đỉnh xuất phát" },
  ],
  "12-6-quy-tac-hinh-hop-va-trong-tam-tu-dien": [
    { label: "Quy tắc Hình hộp $ABCD.A'B'C'D'$:", tex: "$\\overrightarrow{AB} + \\overrightarrow{AD} + \\overrightarrow{AA'} = \\overrightarrow{AC'}$" },
    { label: "Trọng tâm $G$ của tứ diện $ABCD$:", tex: "$\\overrightarrow{GA}+\\overrightarrow{GB}+\\overrightarrow{GC}+\\overrightarrow{GD} = \\vec{0},\\quad G = \\dfrac{A+B+C+D}{4}$" },
  ],
  "12-7-hinh-chieu-doi-xung-he-truc-oxyz": [
    { label: "Hình chiếu của $M(x_0;y_0;z_0)$ lên trục / mặt tọa độ:", tex: "Lên $Ox \\to (x_0;0;0)$; lên $(Oxy) \\to (x_0;y_0;0)$ (khuyết chữ nào cho bằng $0$)" },
    { label: "Điểm $M'$ đối xứng với $M$ qua $I$:", tex: "$M' = 2I - M$" },
  ],
  "12-8-tich-co-huong-va-the-tich-tu-dien-oxyz": [
    { label: "Tích có hướng hai vectơ:", tex: "$[\\vec{a},\\vec{b}] = (a_2b_3-a_3b_2;\\ a_3b_1-a_1b_3;\\ a_1b_2-a_2b_1)$" },
    { label: "Diện tích tam giác $ABC$:", tex: "$S_{\\triangle ABC} = \\dfrac{1}{2}\\left|[\\overrightarrow{AB},\\overrightarrow{AC}]\\right|$" },
    { label: "Thể tích tứ diện $ABCD$:", tex: "$V_{ABCD} = \\dfrac{1}{6}\\left|[\\overrightarrow{AB},\\overrightarrow{AC}]\\cdot\\overrightarrow{AD}\\right|$" },
  ],
  "12-9-khoang-bien-thien-va-khoang-tu-phan-vi-mau-ghep-nhom": [
    { label: "Khoảng biến thiên $R$ (nhóm đầu $[u_1;u_2)$ đến cuối $[u_k;u_{k+1})$):", tex: "$R = u_{k+1} - u_1$" },
    { label: "Khoảng tứ phân vị:", tex: "$\\Delta_Q = Q_3 - Q_1$" },
  ],
  "12-10-phuong-sai-do-lech-chuan-mau-ghep-nhom": [
    { label: "Giá trị đại diện & Số trung bình:", tex: "$c_i = \\dfrac{u_i+u_{i+1}}{2},\\quad \\overline{x} = \\dfrac{1}{n}(n_1 c_1 + \\cdots + n_k c_k)$" },
    { label: "Phương sai $S^2$:", tex: "$S^2 = \\dfrac{1}{n}\\left[n_1(c_1-\\overline{x})^2+\\cdots+n_k(c_k-\\overline{x})^2\\right] = \\dfrac{1}{n}(n_1 c_1^2+\\cdots+n_k c_k^2) - \\overline{x}^2$" },
    { label: "Độ lệch chuẩn $S$:", tex: "$S = \\sqrt{S^2}$" },
  ],
  "12-11-nguyen-ham-so-cap-va-ham-hop-ax-b": [
    { label: "Nguyên hàm lũy thừa & phân thức bậc nhất:", tex: "$\\int (ax+b)^\\alpha dx = \\dfrac{1}{a}\\dfrac{(ax+b)^{\\alpha+1}}{\\alpha+1}+C,\\quad \\int \\dfrac{dx}{ax+b} = \\dfrac{1}{a}\\ln|ax+b|+C$" },
    { label: "Nguyên hàm mũ & lượng giác mở rộng:", tex: "$\\int e^{ax+b}dx = \\dfrac{1}{a}e^{ax+b}+C,\\quad \\int \\cos(ax+b)dx = \\dfrac{1}{a}\\sin(ax+b)+C$" },
  ],
  "12-12-tich-phan-ham-chan-le-can-doi-xung": [
    { label: "Hàm lẻ trên đoạn đối xứng $[-a; a]$:", tex: "$\\int_{-a}^a f(x)\\,dx = 0$" },
    { label: "Hàm chẵn trên đoạn đối xứng $[-a; a]$:", tex: "$\\int_{-a}^a f(x)\\,dx = 2\\int_0^a f(x)\\,dx$" },
    { label: "Tích phân mẫu $b^x + 1$ với $f$ chẵn:", tex: "$\\int_{-a}^a \\dfrac{f(x)}{b^x + 1}\\,dx = \\int_0^a f(x)\\,dx$" },
  ],
  "12-13-dien-tich-hinh-phang-va-the-tich-tron-xoay-chuan": [
    { label: "Diện tích hình phẳng:", tex: "$S = \\int_a^b |f(x) - g(x)|\\,dx$" },
    { label: "Thể tích vật thể theo thiết diện $S(x)$ (KHÔNG có $\\pi$):", tex: "$V = \\int_a^b S(x)\\,dx$" },
    { label: "Thể tích khối tròn xoay quanh $Ox$ (CÓ $\\pi$):", tex: "$V = \\pi\\int_a^b f^2(x)\\,dx$" },
  ],
  "12-13-giai-nhanh-dien-tich-the-tich-elip-va-phao-torus": [
    { label: "Diện tích & Thể tích Elip $\\dfrac{x^2}{a^2}+\\dfrac{y^2}{b^2}=1$:", tex: "$S = \\pi ab,\\quad V_{Ox} = \\dfrac{4}{3}\\pi ab^2,\\quad V_{Oy} = \\dfrac{4}{3}\\pi a^2b$" },
    { label: "Thể tích cái phao (Torus — quay $x^2+(y-R)^2=r^2$ quanh $Ox$):", tex: "$V = 2\\pi^2 r^2 R$" },
  ],
  "12-13-giai-nhanh-cong-parabol-va-chao-paraboloid": [
    { label: "Diện tích cổng Parabol rộng $2R$, cao $h$:", tex: "$S = \\dfrac{4}{3}Rh = \\dfrac{2}{3}S_{\\text{HCN}}$" },
    { label: "Diện tích Parabol cắt đường thẳng tại $x_1, x_2$:", tex: "$S = \\dfrac{|a(x_1 - x_2)^3|}{6}$" },
    { label: "Thể tích chảo Paraboloid:", tex: "$V = \\dfrac{1}{2}\\pi R^2 h$" },
  ],
  "12-13-giai-nhanh-chom-cau-va-hinh-nem": [
    { label: "Chỏm cầu bán kính $R$, cao $h$:", tex: "$V = \\pi h^2\\left(R - \\dfrac{h}{3}\\right),\\quad S_{xq} = 2\\pi Rh$" },
    { label: "Hình nêm qua tâm trụ bán kính $R$, góc $\\alpha$:", tex: "$V_1 = \\dfrac{2}{3}R^3\\tan\\alpha,\\quad V_2 = \\left(\\dfrac{\\pi}{2}-\\dfrac{2}{3}\\right)R^3\\tan\\alpha$" },
  ],
  "12-14-pt-mat-phang-doan-chan-va-khoang-cach-oxyz": [
    { label: "PT mặt phẳng qua $M_0$ có VTPT $\\vec{n}=(a;b;c)$:", tex: "$a(x-x_0) + b(y-y_0) + c(z-z_0) = 0$" },
    { label: "Mặt phẳng đoạn chắn qua $A(a;0;0), B(0;b;0), C(0;0;c)$:", tex: "$\\dfrac{x}{a} + \\dfrac{y}{b} + \\dfrac{z}{c} = 1$" },
    { label: "Khoảng cách từ $M_0$ đến mặt phẳng $(P)$:", tex: "$d(M_0,(P)) = \\dfrac{|ax_0+by_0+cz_0+d|}{\\sqrt{a^2+b^2+c^2}}$" },
  ],
  "12-15-pt-duong-thang-va-khoang-cach-cheo-nhau-oxyz": [
    { label: "Khoảng cách từ điểm $M$ đến đường thẳng $\\Delta$:", tex: "$d(M,\\Delta) = \\dfrac{\\left|[\\overrightarrow{M_0M},\\vec{u}]\\right|}{|\\vec{u}|}$" },
    { label: "Khoảng cách hai đường thẳng chéo nhau $\\Delta_1, \\Delta_2$:", tex: "$d(\\Delta_1,\\Delta_2) = \\dfrac{\\left|[\\vec{u}_1,\\vec{u}_2]\\cdot\\overrightarrow{M_1M_2}\\right|}{\\left|[\\vec{u}_1,\\vec{u}_2]\\right|}$" },
  ],
  "12-16-cong-thuc-goc-trong-khong-gian-oxyz-bay-sin-cos": [
    { label: "Cùng loại (mặt–mặt hoặc đường–đường) dùng $\\cos$:", tex: "$\\cos((P),(Q))=|\\cos(\\vec{n}_1,\\vec{n}_2)|,\\quad \\cos(\\Delta_1,\\Delta_2)=|\\cos(\\vec{u}_1,\\vec{u}_2)|$" },
    { label: "Khác loại (đường–mặt) dùng $\\sin$:", tex: "$\\sin(\\Delta,(P)) = |\\cos(\\vec{u},\\vec{n})| = \\dfrac{|\\vec{u}\\cdot\\vec{n}|}{|\\vec{u}||\\vec{n}|}$" },
  ],
  "12-17-pt-mat-cau-va-tiep-xuc-giao-tuyen": [
    { label: "Phương trình mặt cầu khai triển:", tex: "$x^2+y^2+z^2-2ax-2by-2cz+d=0$ ($R = \\sqrt{a^2+b^2+c^2-d}$)" },
    { label: "Hệ thức Pitago khi $(P)$ cắt mặt cầu $(S)$ theo đường tròn $(H, r)$:", tex: "$R^2 = d^2(I,(P)) + r^2$" },
  ],
  "12-17-mat-cau-ngoai-tiep-chop-va-cuc-tri-tam-ti-cu-oxyz": [
    { label: "Chóp có cạnh bên $SA = h \\perp \\text{đáy}$:", tex: "$R = \\sqrt{R_{\\text{đáy}}^2 + \\dfrac{h^2}{4}}$" },
    { label: "Chóp có mặt bên $(SAB) \\perp \\text{đáy}$ theo giao tuyến $AB$:", tex: "$R = \\sqrt{R_1^2 + R_2^2 - \\dfrac{AB^2}{4}}$" },
    { label: "Tâm tỉ cự $I$ ($k_1\\overrightarrow{IA_1}+\\cdots+k_m\\overrightarrow{IA_m}=\\vec{0}$):", tex: "$k_1\\overrightarrow{MA_1}+\\cdots+k_m\\overrightarrow{MA_m} = (k_1+\\cdots+k_m)\\overrightarrow{MI}$" },
  ],
  "12-18-xac-suat-co-dieu-kien-va-cong-thuc-nhan": [
    { label: "Xác suất có điều kiện ($P(B) > 0$):", tex: "$P(A \\mid B) = \\dfrac{P(AB)}{P(B)}$" },
    { label: "Công thức nhân xác suất tổng quát:", tex: "$P(AB) = P(B)\\cdot P(A \\mid B) = P(A)\\cdot P(B \\mid A)$" },
    { label: "Biến cố đối có điều kiện:", tex: "$P(\\overline{A}\\mid B) = 1 - P(A\\mid B)$" },
  ],
  "12-19-xac-suat-toan-phan-va-cong-thuc-bayes-so-do-cay": [
    { label: "Công thức xác suất toàn phần:", tex: "$P(A) = P(B)P(A\\mid B) + P(\\overline{B})P(A\\mid\\overline{B})$" },
    { label: "Công thức Bayes:", tex: "$P(B \\mid A) = \\dfrac{P(B)P(A\\mid B)}{P(A)} = \\dfrac{P(B)P(A\\mid B)}{P(B)P(A\\mid B) + P(\\overline{B})P(A\\mid\\overline{B})}$" },
  ],

  // ===== V-ACT / ĐGNL =====
  "vact-logic-suy-luan-menh-de-phan-dao": [
    { label: "Mệnh đề phản đảo & tương đương:", tex: "$(P \\Rightarrow Q) \\equiv (\\overline{Q} \\Rightarrow \\overline{P}) \\equiv (\\overline{P} \\lor Q)$" },
    { label: "Bẫy ngôn ngữ điều kiện cần:", tex: "``Chỉ khi $Q$ mới có $P$'' $\\equiv (P \\Rightarrow Q)$" },
    { label: "Phủ định mệnh đề kéo theo:", tex: "$\\overline{P \\Rightarrow Q} \\equiv (P \\land \\overline{Q})$" },
  ],
  "vact-logic-hoan-vi-vong-va-chia-keo-euler": [
    { label: "Hoán vị vòng (xếp $n$ người quanh bàn tròn):", tex: "$(n-1)!$ cách" },
    { label: "Chia $n$ vật giống nhau cho $k$ người (mỗi người $\\ge 0$):", tex: "$C_{n+k-1}^{k-1}$ cách" },
    { label: "Chia $n$ vật giống nhau cho $k$ người (mỗi người $\\ge 1$):", tex: "$C_{n-1}^{k-1}$ cách" },
  ],
  "vact-data-phan-tram-tang-truong-va-diem-phan-tram": [
    { label: "Tốc độ tăng/giảm tương đối (%):", tex: "$\\%\\Delta = \\dfrac{V_{\\text{sau}} - V_{\\text{trước}}}{V_{\\text{trước}}} \\times 100\\%$" },
    { label: "Chênh lệch hai tỉ trọng ($p_2\\% - p_1\\%$):", tex: "Gọi là **điểm phần trăm** (không nhầm với % tăng trưởng)" },
    { label: "Tốc độ tăng trưởng kép hàng năm (CAGR):", tex: "$\\text{CAGR} = \\left(\\dfrac{V_n}{V_0}\\right)^{1/n} - 1$" },
  ],
};

/**
 * Tách thông minh một chuỗi `formulaTex` bất kỳ (trường hợp thẻ mới chưa khai báo nhãn thủ công)
 * theo dấu ";" nằm ngoài môi trường ngoặc nhọn/cases và cặp dấu $.
 */
export function splitFormulaTexSmart(formulaTex: string): FormulaRow[] {
  const clean = String(formulaTex ?? "").trim();
  if (!clean) return [];
  const parts: string[] = [];
  let buf = "";
  let inMath = false;
  let braceDepth = 0;
  let envDepth = 0;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i]!;
    if (ch === "\\" && clean.slice(i, i + 6) === "\\begin") {
      envDepth++;
    } else if (ch === "\\" && clean.slice(i, i + 4) === "\\end") {
      envDepth = Math.max(0, envDepth - 1);
    }
    if (ch === "$" && clean[i - 1] !== "\\") {
      inMath = !inMath;
    } else if (ch === "{" && clean[i - 1] !== "\\") {
      braceDepth++;
    } else if (ch === "}" && clean[i - 1] !== "\\") {
      braceDepth = Math.max(0, braceDepth - 1);
    }

    if (ch === ";" && !inMath && braceDepth === 0 && envDepth === 0) {
      const seg = buf.trim();
      if (seg) parts.push(seg);
      buf = "";
      continue;
    }
    buf += ch;
  }
  if (buf.trim()) parts.push(buf.trim());

  const normalized = parts
    .map((raw) =>
      raw
        .replace(/^\$\s*(?:\\quad|\\qquad|\\ )\s*\$\s*/g, "")
        .replace(/^\$\s*(?:\\quad|\\qquad|\\ )\s*/g, "$")
        .trim(),
    )
    .filter(Boolean);

  if (normalized.length <= 1) {
    return [{ label: "", tex: clean }];
  }

  return normalized.map((seg, idx) => {
    // Nếu đầu đoạn có dạng "Nhãn tiếng Việt: $...$" thì tách nhãn luôn
    const colonMatch = /^([^$]{3,70}?):\s*(\$.+)$/.exec(seg);
    if (colonMatch) {
      return {
        label: `${colonMatch[1]!.trim()}:`,
        tex: colonMatch[2]!.trim(),
      };
    }
    return {
      label: `Công thức ${idx + 1}:`,
      tex: seg,
    };
  });
}

export function getFormulaRowsForCard(slug: string, formulaTex: string): FormulaRow[] {
  const exact = FORMULA_ROWS_BY_SLUG[slug];
  if (exact && exact.length > 0) return exact;
  return splitFormulaTexSmart(formulaTex);
}
