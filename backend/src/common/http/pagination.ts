import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';

export const PAGE_SIZE = 20;
export const MAX_PAGE = 1000;

export class PageQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_PAGE)
  page: number = 1;
}

export type Page<T> = { items: T[]; page: number; pageSize: number; total: number };

export function pageWindow(page: number): { skip: number; take: number } {
  return { skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE };
}

export function toPage<T>(items: T[], page: number, total: number): Page<T> {
  return { items, page, pageSize: PAGE_SIZE, total };
}
