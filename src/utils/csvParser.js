const COMMON_SEPARATORS = [',', ';', '\t', '|', ':'];

export function isFullyQuotedLine(line) {
  const trimmed = line.trim();
  if (trimmed.length < 2) return false;
  if (trimmed[0] !== '"' || trimmed[trimmed.length - 1] !== '"') return false;
  
  const inner = trimmed.slice(1, -1);
  const hasSeparator = COMMON_SEPARATORS.some(sep => inner.includes(sep));
  const hasEscapedQuotes = inner.includes('""');
  
  return hasSeparator && (hasEscapedQuotes || !inner.includes('"'));
}

export function unwrapQuotedLine(line) {
  const trimmed = line.trim();
  if (!isFullyQuotedLine(trimmed)) return line;
  
  let inner = trimmed.slice(1, -1);
  inner = inner.replace(/""/g, '"');
  return inner;
}

export function detectFullyQuotedFormat(content) {
  const lines = content.split(/\r?\n/).filter(line => line.trim());
  if (lines.length === 0) return false;
  
  const sampleLines = lines.slice(0, Math.min(10, lines.length));
  const quotedCount = sampleLines.filter(line => isFullyQuotedLine(line)).length;
  
  return quotedCount >= sampleLines.length * 0.8;
}

export function preprocessContent(content) {
  const isFullyQuoted = detectFullyQuotedFormat(content);
  
  if (!isFullyQuoted) {
    return { content, wasUnwrapped: false };
  }
  
  const lines = content.split(/\r?\n/);
  const unwrappedLines = lines.map(line => {
    if (line.trim()) {
      return unwrapQuotedLine(line);
    }
    return line;
  });
  
  return { content: unwrappedLines.join('\n'), wasUnwrapped: true };
}

export function detectSeparator(content) {
  const { content: processedContent } = preprocessContent(content);
  const lines = processedContent.split(/\r?\n/).filter(line => line.trim());
  if (lines.length === 0) return ',';

  const firstLines = lines.slice(0, Math.min(10, lines.length));
  const separatorCounts = {};

  COMMON_SEPARATORS.forEach(sep => {
    const counts = firstLines.map(line => {
      let count = 0;
      let inQuotes = false;
      for (let i = 0; i < line.length; i++) {
        if (line[i] === '"' && (i === 0 || line[i - 1] !== '\\')) {
          inQuotes = !inQuotes;
        } else if (line[i] === sep && !inQuotes) {
          count++;
        }
      }
      return count;
    });

    const allSame = counts.every(c => c === counts[0] && c > 0);
    const avgCount = counts.reduce((a, b) => a + b, 0) / counts.length;
    
    separatorCounts[sep] = {
      consistent: allSame,
      avgCount,
      variance: allSame ? 0 : Math.max(...counts) - Math.min(...counts)
    };
  });

  let bestSep = ',';
  let bestScore = -1;

  for (const [sep, stats] of Object.entries(separatorCounts)) {
    const score = stats.consistent ? stats.avgCount * 10 : stats.avgCount / (stats.variance + 1);
    if (score > bestScore) {
      bestScore = score;
      bestSep = sep;
    }
  }

  return bestSep;
}

export function parseCSVLine(line, separator) {
  const cells = [];
  let currentCell = '';
  let inQuotes = false;
  let i = 0;

  while (i < line.length) {
    const char = line[i];

    if (char === '"') {
      if (inQuotes && line[i + 1] === '"') {
        currentCell += '"';
        i += 2;
        continue;
      }
      inQuotes = !inQuotes;
      i++;
      continue;
    }

    if (char === separator && !inQuotes) {
      cells.push(currentCell);
      currentCell = '';
      i++;
      continue;
    }

    currentCell += char;
    i++;
  }

  cells.push(currentCell);
  return cells;
}

export function analyzeCSV(content, separator) {
  const { content: processedContent, wasUnwrapped } = preprocessContent(content);
  const lines = processedContent.split(/\r?\n/);
  const errors = [];
  const warnings = [];
  const parsedData = [];
  
  let headerColumnCount = 0;
  let hasHeader = true;

  const nonEmptyLines = lines.map((line, idx) => ({ line, originalIndex: idx }))
    .filter(item => item.line.trim().length > 0);
  
  if (wasUnwrapped) {
    warnings.push({
      row: 0,
      col: null,
      type: 'fully_quoted_format',
      message: 'Format détecté: lignes entièrement quotées (format corrigé automatiquement)',
      severity: 'info'
    });
  }

  if (nonEmptyLines.length === 0) {
    return {
      isValid: false,
      errors: [{ row: 0, col: null, type: 'empty_file', message: 'Le fichier est vide', severity: 'error' }],
      warnings: [],
      parsedData: [],
      headerColumnCount: 0,
      stats: { totalRows: 0, totalColumns: 0, emptyRows: 0, errorCount: 1 }
    };
  }

  nonEmptyLines.forEach((item, index) => {
    const { line, originalIndex } = item;
    const rowNumber = originalIndex + 1;
    const cells = parseCSVLine(line, separator);

    if (index === 0) {
      headerColumnCount = cells.length;
      parsedData.push({
        rowNumber,
        originalIndex,
        cells,
        isHeader: true,
        errors: [],
        warnings: []
      });
      return;
    }

    const rowErrors = [];
    const rowWarnings = [];

    if (cells.length !== headerColumnCount) {
      if (cells.length < headerColumnCount) {
        rowErrors.push({
          row: rowNumber,
          col: cells.length,
          type: 'missing_columns',
          message: `Colonnes manquantes: ${cells.length} au lieu de ${headerColumnCount}`,
          severity: 'error',
          suggestion: `Ajouter ${headerColumnCount - cells.length} colonne(s) vide(s)`,
          fix: () => {
            const fixedCells = [...cells];
            while (fixedCells.length < headerColumnCount) {
              fixedCells.push('');
            }
            return fixedCells;
          }
        });
      } else {
        rowErrors.push({
          row: rowNumber,
          col: headerColumnCount,
          type: 'extra_columns',
          message: `Colonnes en trop: ${cells.length} au lieu de ${headerColumnCount}`,
          severity: 'error',
          suggestion: `Supprimer ${cells.length - headerColumnCount} colonne(s) supplémentaire(s)`,
          fix: () => cells.slice(0, headerColumnCount)
        });
      }
    }

    cells.forEach((cell, colIndex) => {
      const quoteCount = (cell.match(/"/g) || []).length;
      if (quoteCount % 2 !== 0) {
        rowErrors.push({
          row: rowNumber,
          col: colIndex + 1,
          type: 'unmatched_quotes',
          message: `Guillemets non fermés dans la colonne ${colIndex + 1}`,
          severity: 'error',
          suggestion: 'Ajouter un guillemet fermant',
          fix: () => {
            const fixed = [...cells];
            fixed[colIndex] = cell + '"';
            return fixed;
          }
        });
      }

      if (cell.includes(separator) && !line.includes(`"${cell}"`)) {
        rowWarnings.push({
          row: rowNumber,
          col: colIndex + 1,
          type: 'unquoted_separator',
          message: `Le séparateur apparaît dans une cellule non quotée (colonne ${colIndex + 1})`,
          severity: 'warning',
          suggestion: 'Entourer la valeur de guillemets'
        });
      }

      if (cell.trim() === '' && cell.length > 0) {
        rowWarnings.push({
          row: rowNumber,
          col: colIndex + 1,
          type: 'whitespace_only',
          message: `Cellule contenant uniquement des espaces (colonne ${colIndex + 1})`,
          severity: 'warning',
          suggestion: 'Vider complètement la cellule ou ajouter du contenu'
        });
      }
    });

    errors.push(...rowErrors);
    warnings.push(...rowWarnings);

    parsedData.push({
      rowNumber,
      originalIndex,
      cells,
      isHeader: false,
      errors: rowErrors,
      warnings: rowWarnings
    });
  });

  const emptyRowCount = lines.length - nonEmptyLines.length;

  return {
    isValid: errors.length === 0,
    errors,
    warnings,
    parsedData,
    headerColumnCount,
    stats: {
      totalRows: nonEmptyLines.length,
      totalColumns: headerColumnCount,
      emptyRows: emptyRowCount,
      errorCount: errors.length,
      warningCount: warnings.length
    }
  };
}

export function applyFix(parsedData, rowNumber, errorType) {
  return parsedData.map(row => {
    if (row.rowNumber !== rowNumber) return row;
    
    const errorToFix = row.errors.find(e => e.type === errorType);
    if (errorToFix && errorToFix.fix) {
      const fixedCells = errorToFix.fix();
      return {
        ...row,
        cells: fixedCells,
        errors: row.errors.filter(e => e.type !== errorType),
        wasFixed: true
      };
    }
    return row;
  });
}

export function applyAllFixes(parsedData) {
  return parsedData.map(row => {
    let currentCells = [...row.cells];
    let remainingErrors = [];

    row.errors.forEach(error => {
      if (error.fix) {
        currentCells = error.fix();
      } else {
        remainingErrors.push(error);
      }
    });

    return {
      ...row,
      cells: currentCells,
      errors: remainingErrors,
      wasFixed: row.errors.length > remainingErrors.length
    };
  });
}

export function generateCSV(parsedData, separator) {
  return parsedData.map(row => {
    return row.cells.map(cell => {
      if (cell.includes(separator) || cell.includes('"') || cell.includes('\n')) {
        return `"${cell.replace(/"/g, '""')}"`;
      }
      return cell;
    }).join(separator);
  }).join('\n');
}

export function getSeparatorLabel(sep) {
  const labels = {
    ',': 'Virgule (,)',
    ';': 'Point-virgule (;)',
    '\t': 'Tabulation (Tab)',
    '|': 'Pipe (|)',
    ':': 'Deux-points (:)'
  };
  return labels[sep] || sep;
}
