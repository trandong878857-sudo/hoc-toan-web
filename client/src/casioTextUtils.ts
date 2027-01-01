export function stripCasioDisclaimerPrefix(raw: string): string { return String(raw ?? "") .trim()
    .replace(/^Cảnh\s+báo\s+giới\s+hạn\s*(?:\\?&|và)\s*miễn\s+trừ\s+sư\s+phạm\s*:\s*/i, "") .trim(); }
