import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { getCalendarEvents } from "../api/calendar";

export const CALENDAR_QUERY_KEY = ["calendar"] as const;

/** 기간 [from, to) 의 일정. 기간을 바꾸는 동안에는 이전 기간 결과를 유지해 화면이 깜빡이지 않게 한다 */
export const useCalendarEvents = (from: string, to: string) => {
  return useQuery({
    queryKey: [...CALENDAR_QUERY_KEY, from, to],
    queryFn: () => getCalendarEvents(from, to),
    placeholderData: keepPreviousData,
  });
};
