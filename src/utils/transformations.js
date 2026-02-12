/**
 * Transformations modulaires pour le nettoyage CSV (MedusaJS)
 */

// Colonnes typiques de prix dans MedusaJS
const PRICE_COLUMN_PATTERNS = [
  /^price/i,
  /^amount/i,
  /prix/i,
  /montant/i,
  /cost/i,
  /cout/i,
  /tarif/i,
  /_price$/i,
  /_amount$/i
];

// Colonnes typiques de booléens dans MedusaJS
const BOOLEAN_COLUMN_PATTERNS = [
  /^discountable$/i,
  /^manage_inventory$/i,
  /^allow_backorder$/i,
  /^is_/i,
  /^has_/i,
  /disponible/i,
  /actif/i,
  /active/i,
  /enabled/i
];

/**
 * Détecte si une colonne contient des valeurs numériques avec virgule décimale
 */
export function detectDecimalColumns(parsedData) {
  if (parsedData.length < 2) return [];
  
  const headers = parsedData[0]?.cells || [];
  const dataRows = parsedData.slice(1);
  const decimalColumns = [];
  
  headers.forEach((header, colIndex) => {
    // Vérifie si le nom de colonne correspond à un pattern de prix
    const matchesPattern = PRICE_COLUMN_PATTERNS.some(p => p.test(header));
    
    // Vérifie si les valeurs contiennent des virgules décimales
    const hasDecimalCommas = dataRows.some(row => {
      const value = row.cells[colIndex];
      if (!value) return false;
      // Pattern: nombre avec virgule décimale (ex: 9,50 ou 1234,99)
      return /^\d+,\d+$/.test(value.trim());
    });
    
    if (matchesPattern || hasDecimalCommas) {
      decimalColumns.push({
        index: colIndex,
        name: header,
        autoDetected: hasDecimalCommas,
        patternMatch: matchesPattern
      });
    }
  });
  
  return decimalColumns;
}

/**
 * Détecte les colonnes contenant des booléens en français
 */
export function detectBooleanColumns(parsedData) {
  if (parsedData.length < 2) return [];
  
  const headers = parsedData[0]?.cells || [];
  const dataRows = parsedData.slice(1);
  const booleanColumns = [];
  
  const booleanValues = ['vrai', 'faux', 'oui', 'non', '1', '0', 'true', 'false'];
  
  headers.forEach((header, colIndex) => {
    const matchesPattern = BOOLEAN_COLUMN_PATTERNS.some(p => p.test(header));
    
    const hasBooleanValues = dataRows.some(row => {
      const value = row.cells[colIndex]?.toLowerCase().trim();
      return booleanValues.includes(value);
    });
    
    if (matchesPattern || hasBooleanValues) {
      booleanColumns.push({
        index: colIndex,
        name: header,
        autoDetected: hasBooleanValues,
        patternMatch: matchesPattern
      });
    }
  });
  
  return booleanColumns;
}

/**
 * 1. Sanitize Multi-lines: Remplace les retours à la ligne par <br>
 */
export function sanitizeMultilines(parsedData) {
  return parsedData.map(row => ({
    ...row,
    cells: row.cells.map(cell => {
      if (typeof cell !== 'string') return cell;
      return cell.replace(/\r\n|\r|\n/g, '<br>');
    }),
    wasTransformed: true
  }));
}

/**
 * 2. Fix Decimals: Remplace , par . dans les colonnes numériques
 * @param {Array} parsedData - Données parsées
 * @param {Array} columnIndices - Indices des colonnes à traiter (null = auto-détection)
 */
export function fixDecimals(parsedData, columnIndices = null) {
  const columnsToFix = columnIndices || 
    detectDecimalColumns(parsedData).map(c => c.index);
  
  if (columnsToFix.length === 0) return parsedData;
  
  return parsedData.map((row, rowIndex) => {
    if (rowIndex === 0) return row; // Skip header
    
    const newCells = row.cells.map((cell, colIndex) => {
      if (!columnsToFix.includes(colIndex)) return cell;
      if (typeof cell !== 'string') return cell;
      // Remplace la virgule décimale par un point
      return cell.replace(/^(\d+),(\d+)$/, '$1.$2');
    });
    
    return { ...row, cells: newCells, wasTransformed: true };
  });
}

/**
 * 3. Translate Booleans: VRAI/FAUX/OUI/NON/1/0 → true/false
 * @param {Array} parsedData - Données parsées
 * @param {Array} columnIndices - Indices des colonnes à traiter (null = auto-détection)
 */
export function translateBooleans(parsedData, columnIndices = null) {
  const columnsToFix = columnIndices || 
    detectBooleanColumns(parsedData).map(c => c.index);
  
  const trueValues = ['vrai', 'oui', '1', 'true'];
  const falseValues = ['faux', 'non', '0', 'false'];
  
  return parsedData.map((row, rowIndex) => {
    if (rowIndex === 0) return row; // Skip header
    
    const newCells = row.cells.map((cell, colIndex) => {
      if (!columnsToFix.includes(colIndex)) return cell;
      if (typeof cell !== 'string') return cell;
      
      const lower = cell.toLowerCase().trim();
      if (trueValues.includes(lower)) return 'true';
      if (falseValues.includes(lower)) return 'false';
      return cell;
    });
    
    return { ...row, cells: newCells, wasTransformed: true };
  });
}

/**
 * 4. Quote All Fields: Entoure chaque champ de guillemets doubles
 */
export function quoteAllFields(parsedData) {
  // Cette transformation est appliquée lors de l'export, pas sur les données
  // On marque simplement que le quoting global est activé
  return parsedData.map(row => ({
    ...row,
    wasTransformed: true,
    forceQuoting: true
  }));
}

/**
 * 5. Fix Invalid Quotes: Supprime/corrige les guillemets invalides dans les champs
 *    Résout: "Invalid Opening Quote: a quote is found on field"
 *    Stratégie: Si un champ contient des guillemets isolés (non appariés, pas d'échappement),
 *    on les échappe correctement en doublant les guillemets internes.
 */
export function fixInvalidQuotes(parsedData) {
  return parsedData.map((row, rowIndex) => {
    if (rowIndex === 0) return row; // Skip header
    
    const newCells = row.cells.map(cell => {
      if (typeof cell !== 'string') return cell;
      
      // Si la cellule est vide, on ne touche pas
      if (cell.trim() === '') return cell;
      
      // Cherche les guillemets problématiques dans le contenu
      // Un guillemet est "invalide" s'il apparaît au milieu d'un champ non quoté
      // ou s'il y a un nombre impair de guillemets
      const quoteCount = (cell.match(/"/g) || []).length;
      
      if (quoteCount === 0) return cell;
      
      // Si nombre impair de guillemets, c'est le problème classique "Invalid Opening Quote"
      if (quoteCount % 2 !== 0) {
        // On échappe tous les guillemets internes en les doublant
        // Cela garantit un CSV valide
        return cell.replace(/"/g, '""');
      }
      
      // Si guillemets pairs mais pas bien formatés (ex: guillemet au milieu sans échappement)
      // Vérifier si les guillemets ne sont pas déjà correctement échappés
      const hasUnescapedQuotes = /(?<!")"(?!")/.test(cell);
      if (hasUnescapedQuotes) {
        // Remplace les guillemets simples par des guillemets doublés
        return cell.replace(/(?<!")"(?!")/g, '""');
      }
      
      return cell;
    });
    
    return { ...row, cells: newCells, wasTransformed: true };
  });
}

/**
 * Compte les problèmes de guillemets invalides dans les données
 */
export function countInvalidQuotes(parsedData) {
  let count = 0;
  parsedData.forEach((row, rowIndex) => {
    if (rowIndex === 0) return;
    row.cells.forEach(cell => {
      if (typeof cell !== 'string') return;
      const quoteCount = (cell.match(/"/g) || []).length;
      if (quoteCount > 0 && quoteCount % 2 !== 0) count++;
      if (quoteCount > 0 && /(?<!")"(?!")/.test(cell)) count++;
    });
  });
  return count;
}

/**
 * 6. Fix Product Handles: Rend les handles URL-safe
 *    Résout: "Invalid product handle 'gants-latex-b100---small'. It must contain URL safe characters"
 *    Transforme le handle en slug valide:
 *    - Minuscules
 *    - Remplace les espaces et caractères spéciaux par des tirets
 *    - Supprime les tirets multiples consécutifs
 *    - Supprime les tirets en début/fin
 *    - Ne garde que les caractères alphanumériques et tirets
 */
export function fixProductHandles(parsedData) {
  if (parsedData.length < 2) return parsedData;
  
  const headers = parsedData[0]?.cells || [];
  
  // Cherche la colonne "handle" ou "product_handle" ou "Product Handle"
  const handleColIndex = headers.findIndex(h => 
    /^(product[_\s]?)?handle$/i.test(h?.trim() || '')
  );
  
  if (handleColIndex === -1) return parsedData;
  
  return parsedData.map((row, rowIndex) => {
    if (rowIndex === 0) return row; // Skip header
    
    const newCells = [...row.cells];
    const handle = newCells[handleColIndex];
    
    if (typeof handle === 'string' && handle.trim()) {
      newCells[handleColIndex] = slugify(handle);
    }
    
    return { ...row, cells: newCells, wasTransformed: true };
  });
}

/**
 * Slugification URL-safe
 */
export function slugify(text) {
  return text
    .toString()
    .toLowerCase()
    .trim()
    // Remplacer les caractères accentués
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    // Remplacer les caractères non alphanumériques par des tirets
    .replace(/[^a-z0-9]+/g, '-')
    // Supprimer les tirets multiples consécutifs
    .replace(/-{2,}/g, '-')
    // Supprimer les tirets en début et fin
    .replace(/^-+|-+$/g, '');
}

/**
 * Détecte l'index de la colonne handle
 */
export function detectHandleColumn(parsedData) {
  if (parsedData.length < 1) return -1;
  const headers = parsedData[0]?.cells || [];
  return headers.findIndex(h => 
    /^(product[_\s]?)?handle$/i.test(h?.trim() || '')
  );
}

/**
 * Compte les handles invalides
 */
export function countInvalidHandles(parsedData) {
  const handleColIndex = detectHandleColumn(parsedData);
  if (handleColIndex === -1) return 0;
  
  let count = 0;
  parsedData.forEach((row, rowIndex) => {
    if (rowIndex === 0) return;
    const handle = row.cells[handleColIndex];
    if (typeof handle === 'string' && handle.trim()) {
      // Un handle est invalide s'il contient des caractères non URL-safe
      // ou des tirets multiples consécutifs
      if (/[^a-z0-9-]/.test(handle.toLowerCase()) || /-{2,}/.test(handle)) {
        count++;
      }
    }
  });
  return count;
}

/**
 * 7. Propagate Parent to Variations:
 *    - Identifie les lignes parent (type = "Product" ou "Simple" ou la première ligne d'un groupe de handle)
 *    - Copie le nom et la description du parent vers toutes les variations
 *    - Supprime la ligne parent (elle est "variable" / inutile)
 *    
 *    Logique:
 *    - On cherche les colonnes: handle, type, title/name, description
 *    - Le produit parent a type="variable" (ou similaire) 
 *    - Les variations partagent le même handle
 *    - On copie name + description du parent vers les variations
 *    - On supprime la ligne parent
 */
export function propagateParentToVariations(parsedData) {
  if (parsedData.length < 2) return parsedData;
  
  const headers = parsedData[0]?.cells || [];
  
  // Détection des colonnes pertinentes
  const handleCol = findColumnIndex(headers, [/^(product[_\s]?)?handle$/i]);
  const typeCol = findColumnIndex(headers, [/^type$/i, /^product[_\s]?type$/i]);
  const titleCol = findColumnIndex(headers, [/^(product[_\s]?)?(title|name|nom|titre)$/i]);
  const descCol = findColumnIndex(headers, [/^(product[_\s]?)?(description|desc)$/i]);
  
  // Si on ne peut pas trouver au moins handle et title, on ne fait rien
  if (handleCol === -1) {
    console.warn('Colonne handle non trouvée. Propagation impossible.');
    return parsedData;
  }
  
  // Grouper les lignes par handle
  const dataRows = parsedData.slice(1);
  const groups = {};
  
  dataRows.forEach(row => {
    const handle = row.cells[handleCol]?.trim().toLowerCase();
    if (!handle) return;
    
    if (!groups[handle]) {
      groups[handle] = [];
    }
    groups[handle].push(row);
  });
  
  // Identifier les parents et propager vers les variations
  const rowsToRemove = new Set();
  
  Object.entries(groups).forEach(([handle, rows]) => {
    if (rows.length <= 1) return; // Pas de variations, rien à faire
    
    // Trouver le parent:
    // Si colonne type existe: le parent a type "variable" ou "Variable"
    // Sinon: la première ligne du groupe est considérée comme parent
    let parentRow = null;
    let variationRows = [];
    
    if (typeCol !== -1) {
      parentRow = rows.find(r => {
        const type = r.cells[typeCol]?.trim().toLowerCase();
        return type === 'variable' || type === 'parent' || type === 'simple';
      });
      variationRows = rows.filter(r => {
        const type = r.cells[typeCol]?.trim().toLowerCase();
        return type !== 'variable' && type !== 'parent' && type !== 'simple';
      });
    }
    
    // Fallback: si pas de parent trouvé par type, la première ligne est le parent
    if (!parentRow && rows.length > 1) {
      parentRow = rows[0];
      variationRows = rows.slice(1);
    }
    
    if (!parentRow || variationRows.length === 0) return;
    
    // Récupérer le nom et la description du parent
    const parentTitle = titleCol !== -1 ? parentRow.cells[titleCol] : null;
    const parentDesc = descCol !== -1 ? parentRow.cells[descCol] : null;
    
    // Propager vers les variations
    variationRows.forEach(varRow => {
      if (parentTitle && titleCol !== -1) {
        const currentTitle = varRow.cells[titleCol]?.trim();
        if (!currentTitle) {
          varRow.cells[titleCol] = parentTitle;
        }
      }
      
      if (parentDesc && descCol !== -1) {
        const currentDesc = varRow.cells[descCol]?.trim();
        if (!currentDesc) {
          varRow.cells[descCol] = parentDesc;
        }
      }
      
      varRow.wasTransformed = true;
    });
    
    // Marquer la ligne parent pour suppression
    rowsToRemove.add(parentRow.rowNumber);
  });
  
  // Reconstruire le dataset sans les lignes parent
  const result = parsedData.filter(row => !rowsToRemove.has(row.rowNumber));
  
  return result;
}

/**
 * Fonction utilitaire pour trouver l'index d'une colonne par patterns regex
 */
function findColumnIndex(headers, patterns) {
  return headers.findIndex(h => {
    const headerStr = (h || '').trim();
    return patterns.some(p => p.test(headerStr));
  });
}

/**
 * Détecte les colonnes pour la propagation parent → variations
 */
export function detectPropagationColumns(parsedData) {
  if (parsedData.length < 1) return null;
  
  const headers = parsedData[0]?.cells || [];
  
  const handleCol = findColumnIndex(headers, [/^(product[_\s]?)?handle$/i]);
  const typeCol = findColumnIndex(headers, [/^type$/i, /^product[_\s]?type$/i]);
  const titleCol = findColumnIndex(headers, [/^(product[_\s]?)?(title|name|nom|titre)$/i]);
  const descCol = findColumnIndex(headers, [/^(product[_\s]?)?(description|desc)$/i]);
  
  return {
    handleCol: { index: handleCol, name: handleCol !== -1 ? headers[handleCol] : null },
    typeCol: { index: typeCol, name: typeCol !== -1 ? headers[typeCol] : null },
    titleCol: { index: titleCol, name: titleCol !== -1 ? headers[titleCol] : null },
    descCol: { index: descCol, name: descCol !== -1 ? headers[descCol] : null }
  };
}

/**
 * Compte le nombre de produits parents trouvés (lignes qui seront supprimées)
 */
export function countParentRows(parsedData) {
  if (parsedData.length < 2) return { parents: 0, variations: 0, groups: 0 };
  
  const headers = parsedData[0]?.cells || [];
  const handleCol = findColumnIndex(headers, [/^(product[_\s]?)?handle$/i]);
  const typeCol = findColumnIndex(headers, [/^type$/i, /^product[_\s]?type$/i]);
  
  if (handleCol === -1) return { parents: 0, variations: 0, groups: 0 };
  
  const dataRows = parsedData.slice(1);
  const groups = {};
  
  dataRows.forEach(row => {
    const handle = row.cells[handleCol]?.trim().toLowerCase();
    if (!handle) return;
    if (!groups[handle]) groups[handle] = [];
    groups[handle].push(row);
  });
  
  let parents = 0;
  let variations = 0;
  let groupCount = 0;
  
  Object.entries(groups).forEach(([handle, rows]) => {
    if (rows.length <= 1) return;
    groupCount++;
    
    if (typeCol !== -1) {
      const parentCount = rows.filter(r => {
        const type = r.cells[typeCol]?.trim().toLowerCase();
        return type === 'variable' || type === 'parent' || type === 'simple';
      }).length;
      parents += parentCount || 1; // Au moins 1 parent si pas trouvé par type
      variations += rows.length - (parentCount || 1);
    } else {
      parents += 1;
      variations += rows.length - 1;
    }
  });
  
  return { parents, variations, groups: groupCount };
}

/**
 * Clean for Medusa: Applique toutes les transformations
 */
/**
 * Supprime les lignes vides à la fin du CSV
 * Une ligne est considérée "vide" si toutes ses cellules sont vides ou ne contiennent que des espaces
 */
export function removeTrailingEmptyRows(parsedData) {
  if (parsedData.length <= 1) return parsedData; // Keep at least the header
  
  let lastNonEmptyIndex = parsedData.length - 1;
  
  // Scan from the end, skip the header (index 0)
  while (lastNonEmptyIndex > 0) {
    const row = parsedData[lastNonEmptyIndex];
    const isEmpty = row.cells.every(cell => {
      const val = String(cell ?? '').trim();
      return val === '' || val === '""';
    });
    
    if (!isEmpty) break;
    lastNonEmptyIndex--;
  }
  
  // If nothing to remove, return as-is
  if (lastNonEmptyIndex === parsedData.length - 1) return parsedData;
  
  return parsedData.slice(0, lastNonEmptyIndex + 1);
}

/**
 * Compte les lignes vides à la fin du CSV
 */
export function countTrailingEmptyRows(parsedData) {
  if (parsedData.length <= 1) return 0;
  
  let count = 0;
  for (let i = parsedData.length - 1; i > 0; i--) {
    const row = parsedData[i];
    const isEmpty = row.cells.every(cell => {
      const val = String(cell ?? '').trim();
      return val === '' || val === '""';
    });
    
    if (!isEmpty) break;
    count++;
  }
  
  return count;
}

export function cleanForMedusa(parsedData) {
  let result = parsedData;
  
  // 1. Fix invalid quotes first (avant tout autre traitement)
  result = fixInvalidQuotes(result);
  
  // 2. Fix product handles
  result = fixProductHandles(result);
  
  // 3. Propagate parent to variations (et supprimer les parents)
  result = propagateParentToVariations(result);
  
  // 4. Sanitize multilines
  result = sanitizeMultilines(result);
  
  // 5. Fix decimals (auto-detect)
  result = fixDecimals(result, null);
  
  // 6. Translate booleans (auto-detect)
  result = translateBooleans(result, null);
  
  // 7. Mark for quoting
  result = quoteAllFields(result);
  
  // 8. Remove trailing empty rows
  result = removeTrailingEmptyRows(result);
  
  return result;
}

/**
 * Génère le CSV avec options de quoting
 */
export function generateCSVWithOptions(parsedData, separator, forceQuoting = false) {
  const shouldQuoteAll = forceQuoting || parsedData.some(row => row.forceQuoting);
  
  return parsedData.map(row => {
    return row.cells.map(cell => {
      const cellStr = String(cell ?? '');
      
      if (shouldQuoteAll) {
        // Quote everything, escape internal quotes
        return `"${cellStr.replace(/"/g, '""')}"`;
      }
      
      // Quote only if necessary
      if (cellStr.includes(separator) || cellStr.includes('"') || cellStr.includes('\n') || cellStr.includes('<br>')) {
        return `"${cellStr.replace(/"/g, '""')}"`;
      }
      return cellStr;
    }).join(separator);
  }).join('\n');
}

/**
 * Convertit le contenu brut d'un séparateur à un autre
 */
export function convertSeparator(content, fromSep, toSep) {
  const lines = content.split(/\r?\n/);
  
  return lines.map(line => {
    const cells = [];
    let currentCell = '';
    let inQuotes = false;
    
    for (let i = 0; i < line.length; i++) {
      const char = line[i];
      
      if (char === '"') {
        if (inQuotes && line[i + 1] === '"') {
          currentCell += '""';
          i++;
          continue;
        }
        inQuotes = !inQuotes;
        currentCell += char;
        continue;
      }
      
      if (char === fromSep && !inQuotes) {
        cells.push(currentCell);
        currentCell = '';
        continue;
      }
      
      currentCell += char;
    }
    cells.push(currentCell);
    
    return cells.join(toSep);
  }).join('\n');
}

/**
 * Statistiques des transformations appliquées
 */
export function getTransformationStats(parsedData) {
  const decimalCols = detectDecimalColumns(parsedData);
  const booleanCols = detectBooleanColumns(parsedData);
  
  let multilineCount = 0;
  parsedData.forEach(row => {
    row.cells.forEach(cell => {
      if (typeof cell === 'string' && /\r\n|\r|\n/.test(cell)) {
        multilineCount++;
      }
    });
  });
  
  const invalidQuotes = countInvalidQuotes(parsedData);
  const invalidHandles = countInvalidHandles(parsedData);
  const parentStats = countParentRows(parsedData);
  
  return {
    decimalColumns: decimalCols,
    booleanColumns: booleanCols,
    multilineCells: multilineCount,
    invalidQuotes,
    invalidHandles,
    parentRows: parentStats.parents,
    variationRows: parentStats.variations,
    productGroups: parentStats.groups,
    totalRows: parsedData.length,
    hasIssues: decimalCols.length > 0 || booleanCols.length > 0 || multilineCount > 0 || 
               invalidQuotes > 0 || invalidHandles > 0 || parentStats.parents > 0
  };
}
