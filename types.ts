export interface DrugData {
  [key: string]: string | number | undefined;
}

export interface ColumnMapping {
  internalCode: string;
  drugName: string;
  firstDayCode: string; // 首日儲位
  udCode: string;       // UD儲位
  normalCode: string;   // 一般儲位/庫存區
}

export interface AppMetadata {
  lastUpdated: string;
  fileName: string;
}

export enum AppState {
  SEARCH = 'SEARCH',
  UPLOADING = 'UPLOADING', // Processing file
  MAPPING = 'MAPPING'      // Mapping columns
}

export interface SearchResult {
  rowId: number;
  internalCode: string;
  drugName: string;
  firstDayCode: string;
  udCode: string;
  normalCode: string;
  originalData: DrugData;
}
