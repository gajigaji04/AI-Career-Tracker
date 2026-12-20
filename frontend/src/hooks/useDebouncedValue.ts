import { useEffect, useState } from "react";

/** 서버 검색어: 입력이 멈추고 delay(ms) 가 지난 뒤의 값 */
export const SEARCH_DEBOUNCE_MS = 300;

export const useDebouncedValue = <T,>(value: T, delay: number = SEARCH_DEBOUNCE_MS) => {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);

  return debounced;
};
