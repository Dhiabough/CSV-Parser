import React, { useState, useCallback, useMemo } from 'react';
import {
  Upload,
  FileText,
  AlertTriangle,
  CheckCircle,
  XCircle,
  Download,
  Copy,
  Wand2,
  Settings,
  ChevronDown,
  ChevronUp,
  RefreshCw,
  Trash2,
  Eye,
  EyeOff,
  FileCheck,
  AlertCircle,
  Sparkles,
  Replace,
  ToggleLeft,
  Quote,
  AlignLeft,
  ShoppingCart,
  X,
  Link,
  GitMerge,
  Shield
} from 'lucide-react';
import {
  detectSeparator,
  analyzeCSV,
  applyFix,
  applyAllFixes,
  generateCSV,
  getSeparatorLabel
} from './utils/csvParser';
import {
  sanitizeMultilines,
  fixDecimals,
  translateBooleans,
  quoteAllFields,
  cleanForMedusa,
  detectDecimalColumns,
  detectBooleanColumns,
  getTransformationStats,
  generateCSVWithOptions,
  fixInvalidQuotes,
  fixProductHandles,
  propagateParentToVariations,
  countInvalidQuotes,
  countInvalidHandles,
  countParentRows,
  detectPropagationColumns,
  removeTrailingEmptyRows,
  countTrailingEmptyRows
} from './utils/transformations';

const SEPARATORS = [',', ';', '\t', '|', ':'];

function App() {
  const [fileContent, setFileContent] = useState(null);
  const [fileName, setFileName] = useState('');
  const [separator, setSeparator] = useState(',');
  const [autoDetect, setAutoDetect] = useState(true);
  const [analysisResult, setAnalysisResult] = useState(null);
  const [showPreview, setShowPreview] = useState(true);
  const [showOnlyErrors, setShowOnlyErrors] = useState(false);
  const [copySuccess, setCopySuccess] = useState(false);
  const [expandedRows, setExpandedRows] = useState(new Set());
  
  // Transformation states
  const [transformStats, setTransformStats] = useState(null);
  const [appliedTransforms, setAppliedTransforms] = useState([]);
  const [forceQuoting, setForceQuoting] = useState(false);
  const [showColumnModal, setShowColumnModal] = useState(null); // 'decimal' | 'boolean' | null
  const [selectedColumns, setSelectedColumns] = useState([]);

  const handleFileUpload = useCallback((event) => {
    const file = event.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (e) => {
      const content = e.target.result;
      setFileContent(content);
      setFileName(file.name);

      let detectedSep = separator;
      if (autoDetect) {
        detectedSep = detectSeparator(content);
        setSeparator(detectedSep);
      }

      const result = analyzeCSV(content, detectedSep);
      setAnalysisResult(result);
      setExpandedRows(new Set());
    };
    reader.readAsText(file);
  }, [autoDetect, separator]);

  const handleDrop = useCallback((event) => {
    event.preventDefault();
    const file = event.dataTransfer.files[0];
    if (file && file.name.endsWith('.csv')) {
      const input = document.getElementById('file-input');
      const dataTransfer = new DataTransfer();
      dataTransfer.items.add(file);
      input.files = dataTransfer.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }, []);

  const handleDragOver = useCallback((event) => {
    event.preventDefault();
  }, []);

  const handleSeparatorChange = useCallback((newSep) => {
    setSeparator(newSep);
    setAutoDetect(false);
    if (fileContent) {
      const result = analyzeCSV(fileContent, newSep);
      setAnalysisResult(result);
    }
  }, [fileContent]);

  const handleAutoDetect = useCallback(() => {
    setAutoDetect(true);
    if (fileContent) {
      const detectedSep = detectSeparator(fileContent);
      setSeparator(detectedSep);
      const result = analyzeCSV(fileContent, detectedSep);
      setAnalysisResult(result);
    }
  }, [fileContent]);

  const handleFixSingle = useCallback((rowNumber, errorType) => {
    if (!analysisResult) return;
    const fixedData = applyFix(analysisResult.parsedData, rowNumber, errorType);
    const newErrors = fixedData.flatMap(row => row.errors);
    const newWarnings = fixedData.flatMap(row => row.warnings);
    setAnalysisResult({
      ...analysisResult,
      parsedData: fixedData,
      errors: newErrors,
      warnings: newWarnings,
      isValid: newErrors.length === 0,
      stats: {
        ...analysisResult.stats,
        errorCount: newErrors.length,
        warningCount: newWarnings.length
      }
    });
  }, [analysisResult]);

  const handleFixAll = useCallback(() => {
    if (!analysisResult) return;
    const fixedData = applyAllFixes(analysisResult.parsedData);
    const newErrors = fixedData.flatMap(row => row.errors);
    const newWarnings = fixedData.flatMap(row => row.warnings);
    setAnalysisResult({
      ...analysisResult,
      parsedData: fixedData,
      errors: newErrors,
      warnings: newWarnings,
      isValid: newErrors.length === 0,
      stats: {
        ...analysisResult.stats,
        errorCount: newErrors.length,
        warningCount: newWarnings.length
      }
    });
  }, [analysisResult]);

  const handleDownload = useCallback(() => {
    if (!analysisResult) return;
    const csvContent = generateCSVWithOptions(analysisResult.parsedData, separator, forceQuoting);
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    const suffix = appliedTransforms.length > 0 ? '_medusa_ready' : '_corrected';
    link.download = fileName.replace('.csv', `${suffix}.csv`);
    link.click();
  }, [analysisResult, separator, fileName, forceQuoting, appliedTransforms]);

  const handleCopy = useCallback(async () => {
    if (!analysisResult) return;
    const csvContent = generateCSVWithOptions(analysisResult.parsedData, separator, forceQuoting);
    try {
      await navigator.clipboard.writeText(csvContent);
      setCopySuccess(true);
      setTimeout(() => setCopySuccess(false), 2000);
    } catch (err) {
      console.error('Failed to copy:', err);
    }
  }, [analysisResult, separator, forceQuoting]);

  const handleReset = useCallback(() => {
    setFileContent(null);
    setFileName('');
    setAnalysisResult(null);
    setAutoDetect(true);
    setExpandedRows(new Set());
    setTransformStats(null);
    setAppliedTransforms([]);
    setForceQuoting(false);
    setShowColumnModal(null);
    setSelectedColumns([]);
  }, []);

  const toggleRowExpand = useCallback((rowNumber) => {
    setExpandedRows(prev => {
      const newSet = new Set(prev);
      if (newSet.has(rowNumber)) {
        newSet.delete(rowNumber);
      } else {
        newSet.add(rowNumber);
      }
      return newSet;
    });
  }, []);

  // Update analysis with transformation stats
  const updateStats = useCallback((newParsedData) => {
    const stats = getTransformationStats(newParsedData);
    setTransformStats(stats);
  }, []);

  // Transformation handlers
  const handleSanitizeMultilines = useCallback(() => {
    if (!analysisResult) return;
    const transformed = sanitizeMultilines(analysisResult.parsedData);
    setAnalysisResult({ ...analysisResult, parsedData: transformed });
    setAppliedTransforms(prev => [...prev, 'multilines']);
    updateStats(transformed);
  }, [analysisResult, updateStats]);

  const handleFixDecimals = useCallback((columnIndices = null) => {
    if (!analysisResult) return;
    const transformed = fixDecimals(analysisResult.parsedData, columnIndices);
    setAnalysisResult({ ...analysisResult, parsedData: transformed });
    setAppliedTransforms(prev => [...prev, 'decimals']);
    setShowColumnModal(null);
    updateStats(transformed);
  }, [analysisResult, updateStats]);

  const handleTranslateBooleans = useCallback((columnIndices = null) => {
    if (!analysisResult) return;
    const transformed = translateBooleans(analysisResult.parsedData, columnIndices);
    setAnalysisResult({ ...analysisResult, parsedData: transformed });
    setAppliedTransforms(prev => [...prev, 'booleans']);
    setShowColumnModal(null);
    updateStats(transformed);
  }, [analysisResult, updateStats]);

  const handleQuoteAll = useCallback(() => {
    if (!analysisResult) return;
    const transformed = quoteAllFields(analysisResult.parsedData);
    setAnalysisResult({ ...analysisResult, parsedData: transformed });
    setAppliedTransforms(prev => [...prev, 'quoting']);
    setForceQuoting(true);
  }, [analysisResult]);

  const handleFixInvalidQuotes = useCallback(() => {
    if (!analysisResult) return;
    const transformed = fixInvalidQuotes(analysisResult.parsedData);
    setAnalysisResult({ ...analysisResult, parsedData: transformed });
    setAppliedTransforms(prev => [...prev, 'quotes']);
    updateStats(transformed);
  }, [analysisResult, updateStats]);

  const handleFixHandles = useCallback(() => {
    if (!analysisResult) return;
    const transformed = fixProductHandles(analysisResult.parsedData);
    setAnalysisResult({ ...analysisResult, parsedData: transformed });
    setAppliedTransforms(prev => [...prev, 'handles']);
    updateStats(transformed);
  }, [analysisResult, updateStats]);

  const handlePropagateParent = useCallback(() => {
    if (!analysisResult) return;
    const transformed = propagateParentToVariations(analysisResult.parsedData);
    const newErrors = transformed.flatMap(row => row.errors || []);
    const newWarnings = transformed.flatMap(row => row.warnings || []);
    setAnalysisResult({
      ...analysisResult,
      parsedData: transformed,
      errors: newErrors,
      warnings: newWarnings,
      isValid: newErrors.length === 0,
      stats: {
        ...analysisResult.stats,
        totalRows: transformed.length,
        errorCount: newErrors.length,
        warningCount: newWarnings.length
      }
    });
    setAppliedTransforms(prev => [...prev, 'propagate']);
    updateStats(transformed);
  }, [analysisResult, updateStats]);

  const handleRemoveTrailingEmpty = useCallback(() => {
    if (!analysisResult) return;
    const transformed = removeTrailingEmptyRows(analysisResult.parsedData);
    setAnalysisResult({
      ...analysisResult,
      parsedData: transformed,
      stats: {
        ...analysisResult.stats,
        totalRows: transformed.length
      }
    });
    setAppliedTransforms(prev => [...prev, 'trailing']);
    updateStats(transformed);
  }, [analysisResult, updateStats]);

  const handleCleanForMedusa = useCallback(() => {
    if (!analysisResult) return;
    const transformed = cleanForMedusa(analysisResult.parsedData);
    const newErrors = transformed.flatMap(row => row.errors || []);
    const newWarnings = transformed.flatMap(row => row.warnings || []);
    setAnalysisResult({
      ...analysisResult,
      parsedData: transformed,
      errors: newErrors,
      warnings: newWarnings,
      isValid: newErrors.length === 0,
      stats: {
        ...analysisResult.stats,
        totalRows: transformed.length,
        errorCount: newErrors.length,
        warningCount: newWarnings.length
      }
    });
    setAppliedTransforms(['quotes', 'handles', 'propagate', 'multilines', 'decimals', 'booleans', 'quoting', 'trailing']);
    setForceQuoting(true);
    setSeparator(','); // Medusa expects comma separator
    updateStats(transformed);
  }, [analysisResult, updateStats]);

  const handleConvertSeparator = useCallback((newSep) => {
    setSeparator(newSep);
    setAutoDetect(false);
    setAppliedTransforms(prev => [...prev, 'separator']);
  }, []);

  // Open column selection modal
  const openColumnModal = useCallback((type) => {
    if (!analysisResult) return;
    const columns = type === 'decimal' 
      ? detectDecimalColumns(analysisResult.parsedData)
      : detectBooleanColumns(analysisResult.parsedData);
    setSelectedColumns(columns.map(c => c.index));
    setShowColumnModal(type);
  }, [analysisResult]);

  const filteredData = useMemo(() => {
    if (!analysisResult) return [];
    if (showOnlyErrors) {
      return analysisResult.parsedData.filter(row => row.errors.length > 0 || row.warnings.length > 0);
    }
    return analysisResult.parsedData;
  }, [analysisResult, showOnlyErrors]);

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-slate-100">
      {/* Header */}
      <header className="bg-white shadow-sm border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 py-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-indigo-600 rounded-lg">
                <FileCheck className="w-6 h-6 text-white" />
              </div>
              <div>
                <h1 className="text-xl font-bold text-slate-800">CSV Parser & Validator</h1>
                <p className="text-sm text-slate-500">Analysez, corrigez et exportez vos fichiers CSV</p>
              </div>
            </div>
            {analysisResult && (
              <button
                onClick={handleReset}
                className="flex items-center gap-2 px-4 py-2 text-slate-600 hover:text-slate-800 hover:bg-slate-100 rounded-lg transition-colors"
              >
                <RefreshCw className="w-4 h-4" />
                Nouveau fichier
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 py-8 sm:px-6 lg:px-8">
        {!analysisResult ? (
          /* Upload Section */
          <div className="space-y-6">
            {/* Separator Settings */}
            <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-6">
              <div className="flex items-center gap-2 mb-4">
                <Settings className="w-5 h-5 text-slate-600" />
                <h2 className="text-lg font-semibold text-slate-800">Paramètres du séparateur</h2>
              </div>
              <div className="flex flex-wrap items-center gap-4">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoDetect}
                    onChange={(e) => setAutoDetect(e.target.checked)}
                    className="w-4 h-4 text-indigo-600 border-slate-300 rounded focus:ring-indigo-500"
                  />
                  <span className="text-sm text-slate-700">Détection automatique</span>
                </label>
                <div className="flex items-center gap-2">
                  <span className="text-sm text-slate-600">Séparateur manuel:</span>
                  <div className="flex gap-1">
                    {SEPARATORS.map((sep) => (
                      <button
                        key={sep}
                        onClick={() => handleSeparatorChange(sep)}
                        className={`px-3 py-1.5 text-sm rounded-lg border transition-colors ${
                          separator === sep && !autoDetect
                            ? 'bg-indigo-600 text-white border-indigo-600'
                            : 'bg-white text-slate-700 border-slate-300 hover:border-indigo-400'
                        }`}
                      >
                        {getSeparatorLabel(sep).split(' ')[0]}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Upload Zone */}
            <div
              onDrop={handleDrop}
              onDragOver={handleDragOver}
              className="bg-white rounded-xl shadow-sm border-2 border-dashed border-slate-300 hover:border-indigo-400 transition-colors"
            >
              <label className="flex flex-col items-center justify-center py-16 cursor-pointer">
                <input
                  id="file-input"
                  type="file"
                  accept=".csv"
                  onChange={handleFileUpload}
                  className="hidden"
                />
                <div className="p-4 bg-indigo-50 rounded-full mb-4">
                  <Upload className="w-10 h-10 text-indigo-600" />
                </div>
                <p className="text-lg font-medium text-slate-700 mb-1">
                  Glissez-déposez votre fichier CSV ici
                </p>
                <p className="text-sm text-slate-500 mb-4">ou cliquez pour parcourir</p>
                <span className="px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors">
                  Sélectionner un fichier
                </span>
              </label>
            </div>
          </div>
        ) : (
          /* Analysis Results */
          <div className="space-y-6">
            {/* Status Banner */}
            <div className={`rounded-xl p-6 ${
              analysisResult.isValid 
                ? 'bg-emerald-50 border border-emerald-200' 
                : 'bg-red-50 border border-red-200'
            }`}>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-4">
                  {analysisResult.isValid ? (
                    <CheckCircle className="w-10 h-10 text-emerald-600" />
                  ) : (
                    <XCircle className="w-10 h-10 text-red-600" />
                  )}
                  <div>
                    <h2 className={`text-xl font-bold ${
                      analysisResult.isValid ? 'text-emerald-800' : 'text-red-800'
                    }`}>
                      {analysisResult.isValid ? 'Fichier CSV valide' : 'Erreurs détectées'}
                    </h2>
                    <p className={`text-sm ${
                      analysisResult.isValid ? 'text-emerald-600' : 'text-red-600'
                    }`}>
                      {fileName} • {analysisResult.stats.totalRows} lignes • {analysisResult.stats.totalColumns} colonnes
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="px-3 py-1 bg-white rounded-full text-sm font-medium border">
                    Séparateur: {getSeparatorLabel(separator)}
                  </span>
                </div>
              </div>
            </div>

            {/* Stats Cards */}
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-4">
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-blue-100 rounded-lg">
                    <FileText className="w-5 h-5 text-blue-600" />
                  </div>
                  <div>
                    <p className="text-2xl font-bold text-slate-800">{analysisResult.stats.totalRows}</p>
                    <p className="text-sm text-slate-500">Lignes totales</p>
                  </div>
                </div>
              </div>
              <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-4">
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-indigo-100 rounded-lg">
                    <Settings className="w-5 h-5 text-indigo-600" />
                  </div>
                  <div>
                    <p className="text-2xl font-bold text-slate-800">{analysisResult.stats.totalColumns}</p>
                    <p className="text-sm text-slate-500">Colonnes</p>
                  </div>
                </div>
              </div>
              <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-4">
                <div className="flex items-center gap-3">
                  <div className={`p-2 rounded-lg ${analysisResult.stats.errorCount > 0 ? 'bg-red-100' : 'bg-emerald-100'}`}>
                    <XCircle className={`w-5 h-5 ${analysisResult.stats.errorCount > 0 ? 'text-red-600' : 'text-emerald-600'}`} />
                  </div>
                  <div>
                    <p className="text-2xl font-bold text-slate-800">{analysisResult.stats.errorCount}</p>
                    <p className="text-sm text-slate-500">Erreurs</p>
                  </div>
                </div>
              </div>
              <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-4">
                <div className="flex items-center gap-3">
                  <div className={`p-2 rounded-lg ${analysisResult.stats.warningCount > 0 ? 'bg-amber-100' : 'bg-emerald-100'}`}>
                    <AlertTriangle className={`w-5 h-5 ${analysisResult.stats.warningCount > 0 ? 'text-amber-600' : 'text-emerald-600'}`} />
                  </div>
                  <div>
                    <p className="text-2xl font-bold text-slate-800">{analysisResult.stats.warningCount}</p>
                    <p className="text-sm text-slate-500">Avertissements</p>
                  </div>
                </div>
              </div>
            </div>

            {/* Actions Bar */}
            <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  {analysisResult.stats.errorCount > 0 && (
                    <button
                      onClick={handleFixAll}
                      className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors"
                    >
                      <Wand2 className="w-4 h-4" />
                      Corriger toutes les erreurs
                    </button>
                  )}
                  <button
                    onClick={() => setShowOnlyErrors(!showOnlyErrors)}
                    className={`flex items-center gap-2 px-4 py-2 rounded-lg border transition-colors ${
                      showOnlyErrors 
                        ? 'bg-amber-50 text-amber-700 border-amber-300' 
                        : 'bg-white text-slate-700 border-slate-300 hover:border-slate-400'
                    }`}
                  >
                    {showOnlyErrors ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    {showOnlyErrors ? 'Afficher tout' : 'Voir les erreurs'}
                  </button>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={handleCopy}
                    className={`flex items-center gap-2 px-4 py-2 rounded-lg border transition-colors ${
                      copySuccess 
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-300' 
                        : 'bg-white text-slate-700 border-slate-300 hover:border-slate-400'
                    }`}
                  >
                    {copySuccess ? <CheckCircle className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                    {copySuccess ? 'Copié!' : 'Copier'}
                  </button>
                  <button
                    onClick={handleDownload}
                    className="flex items-center gap-2 px-4 py-2 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 transition-colors"
                  >
                    <Download className="w-4 h-4" />
                    Télécharger
                  </button>
                </div>
              </div>
            </div>

            {/* Separator Settings (inline) */}
            <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-4">
              <div className="flex flex-wrap items-center gap-4">
                <span className="text-sm font-medium text-slate-700">Changer le séparateur:</span>
                <button
                  onClick={handleAutoDetect}
                  className={`px-3 py-1.5 text-sm rounded-lg border transition-colors ${
                    autoDetect
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'bg-white text-slate-700 border-slate-300 hover:border-indigo-400'
                  }`}
                >
                  Auto-détection
                </button>
                {SEPARATORS.map((sep) => (
                  <button
                    key={sep}
                    onClick={() => handleSeparatorChange(sep)}
                    className={`px-3 py-1.5 text-sm rounded-lg border transition-colors ${
                      separator === sep && !autoDetect
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-white text-slate-700 border-slate-300 hover:border-indigo-400'
                    }`}
                  >
                    {getSeparatorLabel(sep).split(' ')[0]}
                  </button>
                ))}
              </div>
            </div>

            {/* Transformations Section */}
            <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-4">
              <div className="flex items-center justify-between mb-4">
                <h3 className="font-semibold text-slate-800 flex items-center gap-2">
                  <Sparkles className="w-5 h-5 text-purple-600" />
                  Transformations
                </h3>
                {appliedTransforms.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs text-slate-500">Appliquées:</span>
                    {appliedTransforms.includes('quotes') && (
                      <span className="px-2 py-0.5 bg-red-100 text-red-700 text-xs rounded-full">Guillemets invalides</span>
                    )}
                    {appliedTransforms.includes('handles') && (
                      <span className="px-2 py-0.5 bg-cyan-100 text-cyan-700 text-xs rounded-full">Handles</span>
                    )}
                    {appliedTransforms.includes('propagate') && (
                      <span className="px-2 py-0.5 bg-pink-100 text-pink-700 text-xs rounded-full">Parent→Variations</span>
                    )}
                    {appliedTransforms.includes('multilines') && (
                      <span className="px-2 py-0.5 bg-blue-100 text-blue-700 text-xs rounded-full">Multilignes</span>
                    )}
                    {appliedTransforms.includes('decimals') && (
                      <span className="px-2 py-0.5 bg-green-100 text-green-700 text-xs rounded-full">Décimales</span>
                    )}
                    {appliedTransforms.includes('booleans') && (
                      <span className="px-2 py-0.5 bg-orange-100 text-orange-700 text-xs rounded-full">Booléens</span>
                    )}
                    {appliedTransforms.includes('quoting') && (
                      <span className="px-2 py-0.5 bg-purple-100 text-purple-700 text-xs rounded-full">Guillemets</span>
                    )}
                    {appliedTransforms.includes('separator') && (
                      <span className="px-2 py-0.5 bg-indigo-100 text-indigo-700 text-xs rounded-full">Séparateur</span>
                    )}
                    {appliedTransforms.includes('trailing') && (
                      <span className="px-2 py-0.5 bg-amber-100 text-amber-700 text-xs rounded-full">Lignes vides</span>
                    )}
                  </div>
                )}
              </div>

              {/* Fixes Section - Problems */}
              <div className="mb-4">
                <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">🔧 Corrections de problèmes</p>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  <button
                    onClick={handleFixInvalidQuotes}
                    disabled={appliedTransforms.includes('quotes')}
                    className={`relative flex flex-col items-center gap-1 p-3 rounded-lg border transition-colors ${
                      appliedTransforms.includes('quotes')
                        ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                        : 'bg-white text-slate-700 border-slate-300 hover:border-red-400 hover:bg-red-50'
                    }`}
                  >
                    <Shield className="w-5 h-5" />
                    <span className="text-xs font-medium text-center">Fix guillemets invalides</span>
                    {analysisResult && !appliedTransforms.includes('quotes') && (() => {
                      const count = countInvalidQuotes(analysisResult.parsedData);
                      return count > 0 ? (
                        <span className="absolute -top-2 -right-2 px-1.5 py-0.5 bg-red-500 text-white text-[10px] rounded-full font-bold">{count}</span>
                      ) : null;
                    })()}
                  </button>
                  
                  <button
                    onClick={handleFixHandles}
                    disabled={appliedTransforms.includes('handles')}
                    className={`relative flex flex-col items-center gap-1 p-3 rounded-lg border transition-colors ${
                      appliedTransforms.includes('handles')
                        ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                        : 'bg-white text-slate-700 border-slate-300 hover:border-cyan-400 hover:bg-cyan-50'
                    }`}
                  >
                    <Link className="w-5 h-5" />
                    <span className="text-xs font-medium text-center">Fix handles URL-safe</span>
                    {analysisResult && !appliedTransforms.includes('handles') && (() => {
                      const count = countInvalidHandles(analysisResult.parsedData);
                      return count > 0 ? (
                        <span className="absolute -top-2 -right-2 px-1.5 py-0.5 bg-cyan-500 text-white text-[10px] rounded-full font-bold">{count}</span>
                      ) : null;
                    })()}
                  </button>
                  
                  <button
                    onClick={handlePropagateParent}
                    disabled={appliedTransforms.includes('propagate')}
                    className={`relative flex flex-col items-center gap-1 p-3 rounded-lg border transition-colors ${
                      appliedTransforms.includes('propagate')
                        ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                        : 'bg-white text-slate-700 border-slate-300 hover:border-pink-400 hover:bg-pink-50'
                    }`}
                  >
                    <GitMerge className="w-5 h-5" />
                    <span className="text-xs font-medium text-center">Parent → Variations</span>
                    <span className="text-[10px] text-slate-400 text-center leading-tight">Copier nom/desc + supprimer parent</span>
                    {analysisResult && !appliedTransforms.includes('propagate') && (() => {
                      const stats = countParentRows(analysisResult.parsedData);
                      return stats.parents > 0 ? (
                        <span className="absolute -top-2 -right-2 px-1.5 py-0.5 bg-pink-500 text-white text-[10px] rounded-full font-bold">{stats.parents}</span>
                      ) : null;
                    })()}
                  </button>
                  
                  <button
                    onClick={handleRemoveTrailingEmpty}
                    disabled={appliedTransforms.includes('trailing')}
                    className={`relative flex flex-col items-center gap-1 p-3 rounded-lg border transition-colors ${
                      appliedTransforms.includes('trailing')
                        ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                        : 'bg-white text-slate-700 border-slate-300 hover:border-amber-400 hover:bg-amber-50'
                    }`}
                  >
                    <Trash2 className="w-5 h-5" />
                    <span className="text-xs font-medium text-center">Supprimer lignes vides</span>
                    {analysisResult && !appliedTransforms.includes('trailing') && (() => {
                      const count = countTrailingEmptyRows(analysisResult.parsedData);
                      return count > 0 ? (
                        <span className="absolute -top-2 -right-2 px-1.5 py-0.5 bg-amber-500 text-white text-[10px] rounded-full font-bold">{count}</span>
                      ) : null;
                    })()}
                  </button>
                </div>
              </div>
              
              {/* Transformations Section */}
              <div className="mb-4">
                <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">✨ Transformations de format</p>
                <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                  <button
                    onClick={handleSanitizeMultilines}
                    disabled={appliedTransforms.includes('multilines')}
                    className={`flex flex-col items-center gap-1 p-3 rounded-lg border transition-colors ${
                      appliedTransforms.includes('multilines')
                        ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                        : 'bg-white text-slate-700 border-slate-300 hover:border-blue-400 hover:bg-blue-50'
                    }`}
                  >
                    <AlignLeft className="w-5 h-5" />
                    <span className="text-xs font-medium text-center">Retours ligne → &lt;br&gt;</span>
                  </button>
                  
                  <button
                    onClick={() => openColumnModal('decimal')}
                    disabled={appliedTransforms.includes('decimals')}
                    className={`flex flex-col items-center gap-1 p-3 rounded-lg border transition-colors ${
                      appliedTransforms.includes('decimals')
                        ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                        : 'bg-white text-slate-700 border-slate-300 hover:border-green-400 hover:bg-green-50'
                    }`}
                  >
                    <Replace className="w-5 h-5" />
                    <span className="text-xs font-medium text-center">Décimales , → .</span>
                  </button>
                  
                  <button
                    onClick={() => openColumnModal('boolean')}
                    disabled={appliedTransforms.includes('booleans')}
                    className={`flex flex-col items-center gap-1 p-3 rounded-lg border transition-colors ${
                      appliedTransforms.includes('booleans')
                        ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                        : 'bg-white text-slate-700 border-slate-300 hover:border-orange-400 hover:bg-orange-50'
                    }`}
                  >
                    <ToggleLeft className="w-5 h-5" />
                    <span className="text-xs font-medium text-center">VRAI/FAUX → true/false</span>
                  </button>
                  
                  <button
                    onClick={handleQuoteAll}
                    disabled={appliedTransforms.includes('quoting')}
                    className={`flex flex-col items-center gap-1 p-3 rounded-lg border transition-colors ${
                      appliedTransforms.includes('quoting')
                        ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                        : 'bg-white text-slate-700 border-slate-300 hover:border-purple-400 hover:bg-purple-50'
                    }`}
                  >
                    <Quote className="w-5 h-5" />
                    <span className="text-xs font-medium text-center">Encapsuler " "</span>
                  </button>
                  
                  <button
                    onClick={() => handleConvertSeparator(',')}
                    disabled={separator === ','}
                    className={`flex flex-col items-center gap-1 p-3 rounded-lg border transition-colors ${
                      separator === ','
                        ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                        : 'bg-white text-slate-700 border-slate-300 hover:border-indigo-400 hover:bg-indigo-50'
                    }`}
                  >
                    <Replace className="w-5 h-5" />
                    <span className="text-xs font-medium text-center">; → , (séparateur)</span>
                  </button>
                </div>
              </div>
              
              {/* Medusa Button - Prominent */}
              <button
                onClick={handleCleanForMedusa}
                disabled={appliedTransforms.length >= 8}
                className={`w-full flex items-center justify-center gap-3 px-6 py-3 rounded-lg font-semibold transition-all ${
                  appliedTransforms.length >= 8
                    ? 'bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed'
                    : 'bg-gradient-to-r from-purple-600 to-indigo-600 text-white hover:from-purple-700 hover:to-indigo-700 shadow-lg hover:shadow-xl'
                }`}
              >
                <ShoppingCart className="w-5 h-5" />
                🛒 Nettoyer pour MedusaJS
                <span className="text-xs opacity-75">(applique tout: fixes + transformations)</span>
              </button>
            </div>

            {/* Column Selection Modal */}
            {showColumnModal && (
              <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
                <div className="bg-white rounded-xl shadow-2xl max-w-md w-full mx-4 p-6">
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="text-lg font-semibold text-slate-800">
                      {showColumnModal === 'decimal' ? 'Colonnes numériques' : 'Colonnes booléennes'}
                    </h3>
                    <button
                      onClick={() => setShowColumnModal(null)}
                      className="p-1 text-slate-400 hover:text-slate-600 rounded"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>
                  
                  <p className="text-sm text-slate-600 mb-4">
                    {showColumnModal === 'decimal' 
                      ? 'Sélectionnez les colonnes où convertir les virgules décimales en points.'
                      : 'Sélectionnez les colonnes où convertir VRAI/FAUX en true/false.'
                    }
                  </p>
                  
                  <div className="space-y-2 max-h-60 overflow-y-auto mb-4">
                    {analysisResult?.parsedData[0]?.cells.map((header, idx) => {
                      const isAutoDetected = showColumnModal === 'decimal'
                        ? detectDecimalColumns(analysisResult.parsedData).some(c => c.index === idx)
                        : detectBooleanColumns(analysisResult.parsedData).some(c => c.index === idx);
                      
                      return (
                        <label key={idx} className="flex items-center gap-3 p-2 rounded hover:bg-slate-50 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={selectedColumns.includes(idx)}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setSelectedColumns(prev => [...prev, idx]);
                              } else {
                                setSelectedColumns(prev => prev.filter(i => i !== idx));
                              }
                            }}
                            className="w-4 h-4 text-indigo-600 border-slate-300 rounded focus:ring-indigo-500"
                          />
                          <span className="text-sm text-slate-700">{header || `Colonne ${idx + 1}`}</span>
                          {isAutoDetected && (
                            <span className="px-2 py-0.5 bg-emerald-100 text-emerald-700 text-xs rounded-full">
                              Auto-détecté
                            </span>
                          )}
                        </label>
                      );
                    })}
                  </div>
                  
                  <div className="flex gap-3">
                    <button
                      onClick={() => setShowColumnModal(null)}
                      className="flex-1 px-4 py-2 border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 transition-colors"
                    >
                      Annuler
                    </button>
                    <button
                      onClick={() => {
                        if (showColumnModal === 'decimal') {
                          handleFixDecimals(selectedColumns.length > 0 ? selectedColumns : null);
                        } else {
                          handleTranslateBooleans(selectedColumns.length > 0 ? selectedColumns : null);
                        }
                      }}
                      className="flex-1 px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors"
                    >
                      Appliquer
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Data Preview Table */}
            <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
              <div className="p-4 border-b border-slate-200 bg-slate-50">
                <h3 className="font-semibold text-slate-800">Aperçu des données</h3>
                <p className="text-sm text-slate-500">
                  {showOnlyErrors 
                    ? `Affichage de ${filteredData.length} ligne(s) avec erreurs/avertissements`
                    : `Affichage de ${filteredData.length} ligne(s)`
                  }
                </p>
              </div>
              <div className="overflow-x-auto scrollbar-thin max-h-[500px] overflow-y-auto">
                <table className="w-full">
                  <thead className="bg-slate-50 sticky top-0">
                    <tr>
                      <th className="px-4 py-3 text-left text-xs font-semibold text-slate-600 uppercase tracking-wider border-b">
                        Ligne
                      </th>
                      <th className="px-4 py-3 text-left text-xs font-semibold text-slate-600 uppercase tracking-wider border-b">
                        Statut
                      </th>
                      {analysisResult.parsedData[0]?.cells.map((_, idx) => (
                        <th key={idx} className="px-4 py-3 text-left text-xs font-semibold text-slate-600 uppercase tracking-wider border-b">
                          Col {idx + 1}
                        </th>
                      ))}
                      <th className="px-4 py-3 text-left text-xs font-semibold text-slate-600 uppercase tracking-wider border-b">
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredData.map((row) => (
                      <React.Fragment key={row.rowNumber}>
                        <tr className={`
                          ${row.isHeader ? 'bg-indigo-50 font-semibold' : 'hover:bg-slate-50'}
                          ${row.errors.length > 0 ? 'bg-red-50' : ''}
                          ${row.warnings.length > 0 && row.errors.length === 0 ? 'bg-amber-50' : ''}
                          ${row.wasFixed ? 'bg-emerald-50' : ''}
                        `}>
                          <td className="px-4 py-3 text-sm text-slate-600">
                            {row.rowNumber}
                          </td>
                          <td className="px-4 py-3">
                            {row.isHeader ? (
                              <span className="inline-flex items-center px-2 py-1 rounded-full text-xs font-medium bg-indigo-100 text-indigo-700">
                                En-tête
                              </span>
                            ) : row.errors.length > 0 ? (
                              <span className="inline-flex items-center px-2 py-1 rounded-full text-xs font-medium bg-red-100 text-red-700">
                                <XCircle className="w-3 h-3 mr-1" />
                                {row.errors.length} erreur(s)
                              </span>
                            ) : row.warnings.length > 0 ? (
                              <span className="inline-flex items-center px-2 py-1 rounded-full text-xs font-medium bg-amber-100 text-amber-700">
                                <AlertTriangle className="w-3 h-3 mr-1" />
                                {row.warnings.length} avert.
                              </span>
                            ) : row.wasFixed ? (
                              <span className="inline-flex items-center px-2 py-1 rounded-full text-xs font-medium bg-emerald-100 text-emerald-700">
                                <CheckCircle className="w-3 h-3 mr-1" />
                                Corrigé
                              </span>
                            ) : (
                              <span className="inline-flex items-center px-2 py-1 rounded-full text-xs font-medium bg-slate-100 text-slate-600">
                                <CheckCircle className="w-3 h-3 mr-1" />
                                OK
                              </span>
                            )}
                          </td>
                          {row.cells.map((cell, idx) => {
                            const hasError = row.errors.some(e => e.col === idx + 1);
                            const hasWarning = row.warnings.some(w => w.col === idx + 1);
                            return (
                              <td
                                key={idx}
                                className={`px-4 py-3 text-sm max-w-[200px] truncate ${
                                  hasError ? 'text-red-700 bg-red-100' : 
                                  hasWarning ? 'text-amber-700 bg-amber-100' : 
                                  'text-slate-700'
                                }`}
                                title={cell}
                              >
                                {cell || <span className="text-slate-400 italic">vide</span>}
                              </td>
                            );
                          })}
                          <td className="px-4 py-3">
                            {(row.errors.length > 0 || row.warnings.length > 0) && (
                              <button
                                onClick={() => toggleRowExpand(row.rowNumber)}
                                className="p-1 text-slate-500 hover:text-slate-700 hover:bg-slate-100 rounded"
                              >
                                {expandedRows.has(row.rowNumber) ? (
                                  <ChevronUp className="w-4 h-4" />
                                ) : (
                                  <ChevronDown className="w-4 h-4" />
                                )}
                              </button>
                            )}
                          </td>
                        </tr>
                        {expandedRows.has(row.rowNumber) && (row.errors.length > 0 || row.warnings.length > 0) && (
                          <tr className="bg-slate-50">
                            <td colSpan={row.cells.length + 3} className="px-4 py-3">
                              <div className="space-y-2">
                                {row.errors.map((error, idx) => (
                                  <div key={`error-${idx}`} className="flex items-center justify-between p-3 bg-red-50 border border-red-200 rounded-lg">
                                    <div className="flex items-start gap-3">
                                      <AlertCircle className="w-5 h-5 text-red-600 mt-0.5" />
                                      <div>
                                        <p className="text-sm font-medium text-red-800">{error.message}</p>
                                        {error.suggestion && (
                                          <p className="text-xs text-red-600 mt-1">
                                            💡 Suggestion: {error.suggestion}
                                          </p>
                                        )}
                                      </div>
                                    </div>
                                    {error.fix && (
                                      <button
                                        onClick={() => handleFixSingle(row.rowNumber, error.type)}
                                        className="flex items-center gap-1 px-3 py-1.5 bg-red-600 text-white text-xs rounded-lg hover:bg-red-700 transition-colors"
                                      >
                                        <Wand2 className="w-3 h-3" />
                                        Corriger
                                      </button>
                                    )}
                                  </div>
                                ))}
                                {row.warnings.map((warning, idx) => (
                                  <div key={`warning-${idx}`} className="flex items-start gap-3 p-3 bg-amber-50 border border-amber-200 rounded-lg">
                                    <AlertTriangle className="w-5 h-5 text-amber-600 mt-0.5" />
                                    <div>
                                      <p className="text-sm font-medium text-amber-800">{warning.message}</p>
                                      {warning.suggestion && (
                                        <p className="text-xs text-amber-600 mt-1">
                                          💡 Suggestion: {warning.suggestion}
                                        </p>
                                      )}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-200 bg-white mt-12">
        <div className="max-w-7xl mx-auto px-4 py-6 sm:px-6 lg:px-8">
          <p className="text-center text-sm text-slate-500">
            CSV Parser & Validator • Analysez et corrigez vos fichiers CSV en toute simplicité
          </p>
        </div>
      </footer>
    </div>
  );
}

export default App;
