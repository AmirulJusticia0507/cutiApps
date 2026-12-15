import Swal, { type SweetAlertIcon } from 'sweetalert2';

const palette = {
  confirmButtonColor: '#0284c7',
  cancelButtonColor: '#64748b',
  buttonsStyling: true,
};

export function notify(icon: SweetAlertIcon, title: string, text: string) {
  return Swal.fire({ icon, title, text, ...palette });
}

export async function confirmAction(title: string, text: string, confirmText = 'Ya, lanjutkan') {
  const result = await Swal.fire({
    icon: 'warning',
    title,
    text,
    showCancelButton: true,
    confirmButtonText: confirmText,
    cancelButtonText: 'Batal',
    ...palette,
  });
  return result.isConfirmed;
}
