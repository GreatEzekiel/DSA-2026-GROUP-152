import { createContext, useContext } from "react";

export const ToastContext = createContext({
  show: () => { },
  success: () => { },
  error: () => { },
  info: () => { },
});

export function useToast() {
  return useContext(ToastContext);
}
