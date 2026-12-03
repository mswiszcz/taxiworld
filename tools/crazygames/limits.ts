export const MB = 1_000_000;

const MOBILE_HOMEPAGE_BYTES = 20 * MB;
const INITIAL_DOWNLOAD_BYTES = 50 * MB;
const TOTAL_BYTES = 250 * MB;
const MAX_FILES = 1500;

export interface UploadSize {
  bytes: number;
  files: number;
}

export interface UploadVerdict {
  errors: string[];
  warnings: string[];
}

function megabytes(bytes: number): string {
  return `${(bytes / MB).toFixed(1)} MB`;
}

export function uploadVerdict({ bytes, files }: UploadSize): UploadVerdict {
  const errors: string[] = [];
  const warnings: string[] = [];
  if (bytes > TOTAL_BYTES) {
    errors.push(`Total size ${megabytes(bytes)} exceeds the ${megabytes(TOTAL_BYTES)} limit.`);
  }
  if (bytes > INITIAL_DOWNLOAD_BYTES) {
    errors.push(
      `Size ${megabytes(bytes)} exceeds the ${megabytes(INITIAL_DOWNLOAD_BYTES)} initial download limit.`,
    );
  } else if (bytes > MOBILE_HOMEPAGE_BYTES) {
    warnings.push(
      `Size ${megabytes(bytes)} exceeds ${megabytes(MOBILE_HOMEPAGE_BYTES)}; not eligible for the mobile homepage.`,
    );
  }
  if (files > MAX_FILES) {
    errors.push(`${files} files exceed the ${MAX_FILES} file limit.`);
  }
  return { errors, warnings };
}
