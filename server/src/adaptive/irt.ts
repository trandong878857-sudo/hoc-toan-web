export const IRT_MIN_RESPONSES = 200; export interface IrtItemParams { a: number; b: number; c: number; }
export interface IrtItem extends IrtItemParams { id: number; }
function saneParams(params: IrtItemParams): IrtItemParams { return { a: Number.isFinite(params.a) && params.a > 0 ? Math.min(3, params.a) : 1,
    b: Number.isFinite(params.b) ? Math.max(-4, Math.min(4, params.b)) : 0, c: Number.isFinite(params.c) ? Math.max(0, Math.min(0.5, params.c)) : 0.2, }; }
export function isIrtReady(responseCount: number): boolean { return Number.isFinite(responseCount) && responseCount >= IRT_MIN_RESPONSES; }
export function irtProbability(theta: number, params: IrtItemParams): number { const { a, b, c } = saneParams(params);
  const t = Number.isFinite(theta) ? Math.max(-6, Math.min(6, theta)) : 0; const logistic = 1 / (1 + Math.exp(-a * (t - b))); return c + (1 - c) * logistic; }
export function fisherInformation(theta: number, params: IrtItemParams): number { const { a, c } = saneParams(params); const p = irtProbability(theta, params);
  if (p <= 0 || p >= 1) return 0; const ratio = (p - c) / (1 - c); return a * a * ratio * ratio * ((1 - p) / p); }
export function selectNextItem(theta: number, items: IrtItem[], usedIds: ReadonlySet<number> = new Set(),): IrtItem | null { let best: IrtItem | null = null;
  let bestInfo = -1; for (const item of items) { if (usedIds.has(item.id)) continue; const info = fisherInformation(theta, item); if (info > bestInfo) {
      bestInfo = info; best = item; } }
  return best; }
export function estimateTheta(responses: Array<{ correct: boolean; params: IrtItemParams }>,): number { if (!responses.length) return 0; let bestTheta = 0;
  let bestLogLikelihood = Number.NEGATIVE_INFINITY; for (let theta = -4; theta <= 4.0001; theta += 0.05) { let logLikelihood = 0;
    for (const response of responses) { const p = Math.min(0.999, Math.max(0.001, irtProbability(theta, response.params)));
      logLikelihood += response.correct ? Math.log(p) : Math.log(1 - p); }
    if (logLikelihood > bestLogLikelihood) { bestLogLikelihood = logLikelihood; bestTheta = theta; } }
  return Math.round(bestTheta * 100) / 100; }
export interface CalibrationResponse { correct: boolean; theta?: number; totalScore?: number; }
export function calibrateItemParams(responses: CalibrationResponse[]): IrtItemParams | null { if (!isIrtReady(responses.length)) return null;
  const clamp=(v:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,v));
  const thetas = responses.map(r=> Number.isFinite(r.theta) ? clamp(r.theta as number,-4,4)
    : Number.isFinite(r.totalScore) ? clamp(((r.totalScore as number)-5)/2,-4,4) : 0); const hasSpread = Math.max(...thetas)-Math.min(...thetas) > 0.5;
  if (!hasSpread) { const p = responses.filter(r=>r.correct).length/responses.length; const pc = clamp(p,0.02,0.98);
    return { a:1, b: clamp(-Math.log(pc/(1-pc)),-4,4), c: clamp(Math.min(0.2, pc*0.5),0,0.35) }; }
  let best: IrtItemParams={a:1,b:0,c:0.2}; let bestLL=-Infinity; for (const a of [0.2,0.4,0.6,0.8,1,1.3,1.6,2,2.5,3])
   for (let b=-4;b<=4.001;b+=0.25)
    for (const c of [0,0.05,0.1,0.15,0.2,0.25,0.3,0.35]) { let ll=0; for (let i=0;i<responses.length;i++){
        const p=clamp(irtProbability(thetas[i] as number,{a,b,c}),0.001,0.999); ll += responses[i]?.correct ? Math.log(p) : Math.log(1-p); }
      ll -= 0.5*Math.pow(Math.log(a),2); if (ll>bestLL){bestLL=ll;best={a,b:Math.round(b*100)/100,c};} }
  return { a:clamp(best.a,0.2,3), b:clamp(best.b,-4,4), c:clamp(best.c,0,0.35) }; }
