// Chuyển lỗi kỹ thuật thành câu tiếng Việt dễ hiểu. Lỗi do database tự đặt (đã là tiếng Việt) giữ nguyên.
export interface DbError { message: string; code?: string; details?: string | null; hint?: string | null }

const BY_CODE: Record<string, string> = {
  '42501': 'Bạn không có quyền thực hiện thao tác này.',
  '23505': 'Dữ liệu này đã tồn tại.',
  '23514': 'Dữ liệu chưa hợp lệ.',
  '53100': 'Đã đạt hạn mức dung lượng.',
  'PGRST301': 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.',
  'PGRST106': 'Máy chủ chưa mở quyền truy cập schema. Xem docs/SETUP.md, bước 3.',
};

const VIETNAMESE = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;

export function friendlyError(e: unknown): string {
  if (!e) return 'Đã có lỗi xảy ra.';
  if (typeof e === 'string') return e;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return 'Mất kết nối mạng. Vui lòng kiểm tra Internet rồi thử lại.';
  const err = e as Partial<DbError> & { status?: number; name?: string };
  const msg = err.message ?? '';
  if (VIETNAMESE.test(msg)) return msg;
  if (/Invalid login credentials/i.test(msg)) return 'Email hoặc mật khẩu không đúng.';
  if (/Email not confirmed/i.test(msg)) return 'Email chưa được xác nhận. Kiểm tra hộp thư của bạn.';
  if (/Invalid TOTP code|invalid code/i.test(msg)) return 'Mã xác thực không đúng hoặc đã hết hạn.';
  if (/rate limit|too many/i.test(msg)) return 'Bạn thao tác quá nhanh. Vui lòng đợi một lát rồi thử lại.';
  if (/Password should be/i.test(msg)) return 'Mật khẩu chưa đủ mạnh (tối thiểu 10 ký tự, có chữ và số).';
  if (/Failed to fetch|NetworkError|Load failed/i.test(msg)) return 'Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.';
  if (err.code && BY_CODE[err.code]) return BY_CODE[err.code];
  if (/permission denied/i.test(msg)) return BY_CODE['42501'];
  if (/violates check constraint/i.test(msg)) return 'Dữ liệu chưa hợp lệ, vui lòng kiểm tra lại các ô nhập.';
  return msg ? `Đã có lỗi: ${msg}` : 'Đã có lỗi xảy ra.';
}

/** Gỡ {data, error} của supabase-js, ném lỗi nếu có. */
export async function unwrap<T>(p: PromiseLike<{ data: T | null; error: unknown }>): Promise<T> {
  const { data, error } = await p;
  if (error) throw error;
  return data as T;
}
