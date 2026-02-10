import React, { useState, useMemo, useEffect } from 'react';
import { TopNavigation } from './components/TopNavigation';
import { FileUpload } from './components/FileUpload';
import { ColumnMapper } from './components/ColumnMapper';
import { ResultsList } from './components/ResultsList';
import { parseExcelFile, guessColumn } from './utils/excelUtils';
import { DrugData, ColumnMapping, SearchResult, AppMetadata } from './types';
import { Search, X, Database, AlertCircle, UploadCloud, Globe } from 'lucide-react';

// Keys for localStorage
const STORAGE_KEY_DATA = 'pharmalocate_data';
const STORAGE_KEY_MAPPING = 'pharmalocate_mapping';
const STORAGE_KEY_META = 'pharmalocate_meta';

// Shared data path (Optional: For team sync via Git)
const SHARED_DATA_URL = '/database.json';

function App() {
  // App State
  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);
  const [uploadStep, setUploadStep] = useState<'FILE' | 'MAPPING'>('FILE');
  
  // Data State
  const [data, setData] = useState<DrugData[]>([]);
  const [mapping, setMapping] = useState<ColumnMapping | null>(null);
  const [metadata, setMetadata] = useState<AppMetadata | null>(null);
  const [isSharedData, setIsSharedData] = useState(false);

  // Temporary Upload State
  const [tempData, setTempData] = useState<DrugData[]>([]);
  const [tempHeaders, setTempHeaders] = useState<string[]>([]);
  const [tempFileName, setTempFileName] = useState<string>("");
  const [tempMapping, setTempMapping] = useState<ColumnMapping>({
    internalCode: "",
    drugName: "",
    firstDayCode: "",
    udCode: "",
    normalCode: ""
  });
  
  // Search State
  const [searchQuery, setSearchQuery] = useState("");
  const [isProcessing, setIsProcessing] = useState(false);

  // Initial Load: Try LocalStorage, then try Shared JSON
  useEffect(() => {
    const loadData = async () => {
      try {
        // 1. Try LocalStorage first (User override)
        const storedData = localStorage.getItem(STORAGE_KEY_DATA);
        const storedMapping = localStorage.getItem(STORAGE_KEY_MAPPING);
        const storedMeta = localStorage.getItem(STORAGE_KEY_META);

        if (storedData && storedMapping && storedMeta) {
          setData(JSON.parse(storedData));
          setMapping(JSON.parse(storedMapping));
          setMetadata(JSON.parse(storedMeta));
          setIsSharedData(false);
          return;
        }

        // 2. If no local data, try fetching shared data
        try {
          const response = await fetch(SHARED_DATA_URL);
          if (response.ok) {
            const json = await response.json();
            if (json.data && json.mapping) {
              setData(json.data);
              setMapping(json.mapping);
              setMetadata(json.metadata || { 
                lastUpdated: new Date().toLocaleDateString(), 
                fileName: "Team Shared Database" 
              });
              setIsSharedData(true);
            }
          }
        } catch (fetchErr) {
          // Ignore fetch errors, just no shared data
          console.log("No shared database found.");
        }
      } catch (e) {
        console.error("Failed to load data", e);
      }
    };
    loadData();
  }, []);

  // Handlers
  const handleFileSelect = async (file: File) => {
    setIsProcessing(true);
    try {
      setTempFileName(file.name);
      const { headers: extractedHeaders, data: extractedData } = await parseExcelFile(file);
      setTempHeaders(extractedHeaders);
      setTempData(extractedData);
      
      const guessedMapping: ColumnMapping = {
        internalCode: guessColumn(extractedHeaders, ['院內碼', 'code', 'id', '料號']),
        drugName: guessColumn(extractedHeaders, ['藥名', 'name', '品名', '藥品名稱', '英文名']),
        firstDayCode: guessColumn(extractedHeaders, ['首日區', '首日儲位', '首日', 'first', 'day']),
        udCode: guessColumn(extractedHeaders, ['UD區', 'UD儲位', 'UD', 'unit dose']),
        normalCode: guessColumn(extractedHeaders, ['庫存區', '儲位', 'location', 'pos', '位址'])
      };

      if (guessedMapping.normalCode === guessedMapping.firstDayCode) guessedMapping.normalCode = "";
      if (guessedMapping.normalCode === guessedMapping.udCode) guessedMapping.normalCode = "";

      setTempMapping(guessedMapping);
      setUploadStep('MAPPING');
    } catch (error) {
      console.error("Failed to parse file", error);
      alert("解析檔案失敗，請確保檔案未加密且格式正確。");
    } finally {
      setIsProcessing(false);
    }
  };

  const handleConfirmUpload = (finalMapping: ColumnMapping) => {
    try {
      const now = new Date().toLocaleString('zh-TW', { hour12: false });
      const newMeta = { lastUpdated: now, fileName: tempFileName };

      // Update State
      setData(tempData);
      setMapping(finalMapping);
      setMetadata(newMeta);
      setIsSharedData(false); // User is now using local data
      
      // Persist to LocalStorage
      localStorage.setItem(STORAGE_KEY_DATA, JSON.stringify(tempData));
      localStorage.setItem(STORAGE_KEY_MAPPING, JSON.stringify(finalMapping));
      localStorage.setItem(STORAGE_KEY_META, JSON.stringify(newMeta));

      // Reset UI
      setIsUploadModalOpen(false);
      setUploadStep('FILE');
      setSearchQuery("");
      
      setTempData([]);
      
      // Show info about syncing
      alert("資料已更新！\n注意：此更新僅儲存在您的瀏覽器中。\n\n若要全員同步更新，請將 Excel 匯出的 JSON 檔案提交至程式碼儲存庫中。");

    } catch (e) {
      alert("儲存失敗: 資料量可能過大，超過瀏覽器儲存限制。");
    }
  };

  const handleCancelUpload = () => {
    setIsUploadModalOpen(false);
    setUploadStep('FILE');
    setTempData([]);
  };

  const handleClearLocal = () => {
    if (confirm("確定要清除本地資料並嘗試重新載入共用資料庫嗎？")) {
      localStorage.removeItem(STORAGE_KEY_DATA);
      localStorage.removeItem(STORAGE_KEY_MAPPING);
      localStorage.removeItem(STORAGE_KEY_META);
      window.location.reload();
    }
  };

  const filteredResults: SearchResult[] = useMemo(() => {
    if (!searchQuery.trim() || !mapping || data.length === 0) return [];

    const query = searchQuery.toLowerCase().trim();
    
    return data
      .filter((row) => {
        const internalCode = String(row[mapping.internalCode] || "").toLowerCase();
        const drugName = String(row[mapping.drugName] || "").toLowerCase();
        return internalCode.includes(query) || drugName.includes(query);
      })
      .map((row, index) => ({
        rowId: index + 2,
        internalCode: String(row[mapping.internalCode] || ""),
        drugName: String(row[mapping.drugName] || ""),
        firstDayCode: String(row[mapping.firstDayCode] || ""),
        udCode: String(row[mapping.udCode] || ""),
        normalCode: String(row[mapping.normalCode] || ""),
        originalData: row
      }))
      .slice(0, 50);
  }, [data, searchQuery, mapping]);

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <TopNavigation 
        onUploadClick={() => setIsUploadModalOpen(true)} 
        lastUpdated={metadata?.lastUpdated || null}
        fileName={metadata?.fileName || null}
      />

      {isSharedData && (
        <div className="bg-emerald-50 border-b border-emerald-100 px-4 py-2 text-center text-xs text-emerald-700 flex justify-center items-center">
          <Globe className="w-3 h-3 mr-1" />
          目前使用雲端共用資料庫
        </div>
      )}

      {!isSharedData && mapping && (
        <div className="bg-amber-50 border-b border-amber-100 px-4 py-2 text-center text-xs text-amber-700 flex justify-center items-center gap-2">
          <AlertCircle className="w-3 h-3" />
          <span>目前使用本地暫存資料 (僅您可見)</span>
          <button onClick={handleClearLocal} className="underline hover:text-amber-900">
            清除並重整
          </button>
        </div>
      )}

      <main className="flex-grow max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8">
        
        {/* Empty State / No Data */}
        {!mapping && !isUploadModalOpen && (
           <div className="flex flex-col items-center justify-center py-20 text-center animate-fade-in-up">
              <div className="bg-white p-8 rounded-2xl shadow-sm border border-slate-100 max-w-md">
                <div className="w-16 h-16 bg-primary-100 text-primary-600 rounded-full flex items-center justify-center mx-auto mb-6">
                  <Database className="w-8 h-8" />
                </div>
                <h2 className="text-2xl font-bold text-slate-900 mb-2">尚未建立資料庫</h2>
                <p className="text-slate-500 mb-8">
                  目前系統中沒有藥品資料。請點擊右上角或下方按鈕上傳最新的 Excel 儲位表。
                </p>
                <button 
                  onClick={() => setIsUploadModalOpen(true)}
                  className="w-full px-6 py-3 bg-primary-600 hover:bg-primary-700 text-white font-medium rounded-xl transition-colors shadow-sm"
                >
                  立即上傳檔案
                </button>
                <p className="text-xs text-slate-400 mt-4">
                  * 本地上傳資料僅儲存於此瀏覽器。
                </p>
              </div>
           </div>
        )}

        {/* Search Interface */}
        {mapping && (
          <div className="max-w-4xl mx-auto">
            <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-2 mb-8 sticky top-20 z-40 transition-shadow focus-within:ring-4 ring-primary-500/10">
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
                  <Search className="h-6 w-6 text-slate-400" />
                </div>
                <input
                  type="text"
                  className="block w-full pl-12 pr-4 py-4 bg-transparent border-none rounded-xl text-lg text-slate-900 focus:ring-0 placeholder-slate-400"
                  placeholder="輸入院內碼或藥品名稱..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  autoFocus
                />
                {searchQuery && (
                  <button 
                    onClick={() => setSearchQuery('')}
                    className="absolute inset-y-0 right-0 pr-4 flex items-center text-slate-400 hover:text-slate-600"
                  >
                    <X className="w-5 h-5" />
                  </button>
                )}
              </div>
            </div>

            <ResultsList results={filteredResults} hasSearched={!!searchQuery} />
            
            {!searchQuery && (
               <div className="text-center mt-20 opacity-50">
                  <p className="text-slate-400">請輸入關鍵字開始查詢</p>
               </div>
            )}
          </div>
        )}
      </main>

      {/* Upload Modal Overlay */}
      {isUploadModalOpen && (
        <div className="fixed inset-0 z-[100] bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl max-h-[90vh] overflow-y-auto flex flex-col">
            <div className="p-4 border-b border-slate-100 flex justify-between items-center bg-slate-50 rounded-t-2xl">
              <h2 className="text-lg font-bold text-slate-900 flex items-center">
                <UploadCloud className="w-5 h-5 mr-2 text-primary-600" />
                更新藥品資料庫
              </h2>
              <button 
                onClick={handleCancelUpload}
                className="p-2 hover:bg-slate-200 rounded-full transition-colors text-slate-500"
              >
                <X className="w-6 h-6" />
              </button>
            </div>
            
            <div className="p-6 md:p-8 overflow-y-auto flex-grow">
              {uploadStep === 'FILE' && (
                <div className="space-y-6">
                  <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 flex items-start gap-3 text-amber-800 text-sm">
                    <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5" />
                    <div>
                      <p className="font-bold mb-1">注意：資料覆蓋</p>
                      <p>上傳新檔案將會完全覆蓋「您當前瀏覽器」的藥品資料庫。</p>
                      <p className="mt-2 text-amber-700/80 text-xs">
                        * 此操作不會影響其他使用者的資料。若需更新所有人的資料庫，請聯繫管理員更新 GitHub 專案中的 `database.json`。
                      </p>
                    </div>
                  </div>
                  <FileUpload onFileSelect={handleFileSelect} isProcessing={isProcessing} />
                </div>
              )}

              {uploadStep === 'MAPPING' && (
                <ColumnMapper 
                  headers={tempHeaders}
                  initialMapping={tempMapping}
                  onConfirm={handleConfirmUpload}
                  onCancel={() => setUploadStep('FILE')}
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;