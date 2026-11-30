import { api } from '../../../api/client';
import { downloadBlob, exportPdf, exportRaster, readImageFile, createRasterImageElement, traceRasterToElements } from '../svgExport';
import { loadSvgFile, loadVdrawFile } from '../import/svgImport';
import { replaceLightDarkColors } from '../svgUtils';

export function createFileActions(ctx) {
  const { canvasObj, work, dialog, svgRef, setStatus, setDialog, setDocSize, setView, sync, pushHistory, commit } = ctx;

const exportSvg = async () => {
    const title = work?.title || 'drawing';
    try {
      const svg = await api.post('/svg/export', { project: canvasObj.toJSON(), title });
      if (typeof svg === 'string' && svg.includes('<svg')) {
        downloadBlob(new Blob([svg], { type: 'image/svg+xml' }), `${title}.svg`);
        setStatus('SVG экспортирован');
        return;
      }
      throw new Error('Некорректный ответ сервера');
    } catch (e) {
      console.error('Server SVG export failed, using local fallback:', e);
      const svg = canvasObj.toSVGString();
      downloadBlob(new Blob([svg], { type: 'image/svg+xml' }), `${title}.svg`);
      setStatus('SVG экспортирован локально');
    }
  };

const doExportRaster = async (format) => {
    try {
      const markup = replaceLightDarkColors(canvasObj.toSVGString());
      const blob = await exportRaster(markup, work?.title || 'drawing', format, {
        background: format === 'image/jpeg' ? '#ffffff' : 'transparent',
        scale: 2,
      });
      setStatus(`Экспорт ${format.split('/')[1].toUpperCase()} готов`);
      return blob;
    } catch (e) {
      console.error(e);
      alert(e.message);
      return null;
    }
  };

const doExportPdf = async () => {
    try {
      const markup = replaceLightDarkColors(canvasObj.toSVGString());
      const doc = new DOMParser().parseFromString(markup, 'image/svg+xml');
      const svgEl = doc.querySelector('parsererror') ? svgRef.current : doc.documentElement;
      await exportPdf(svgEl, work?.title || 'drawing', { width: canvasObj.width, height: canvasObj.height, unit: canvasObj.unit });
      setStatus('PDF экспортирован');
    } catch (e) {
      console.error(e);
      alert(e.message);
    }
  };

const onImportFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      if (file.name.toLowerCase().endsWith('.vdraw')) {
        const project = await loadVdrawFile(file);
        canvasObj.fromJSON(project);
        setDocSize({ width: canvasObj.width, height: canvasObj.height, unit: canvasObj.unit });
        sync();
        pushHistory();
        setStatus('Проект загружен');
        return;
      }
      const result = await loadSvgFile(file);
      setDialog({ type: 'import', ...result, fileName: file.name });
    } catch (err) {
      console.error(err);
      alert('Ошибка импорта: ' + err.message);
    }
  };

const confirmImport = () => {
    if (!dialog?.project) return;
    canvasObj.fromJSON(dialog.project);
    setDocSize({ width: canvasObj.width, height: canvasObj.height, unit: canvasObj.unit });
    setView({ x: 0, y: 0, zoom: 1 });
    sync();
    pushHistory();
    setDialog(null);
    setStatus('SVG импортирован');
  };

const onInsertImage = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const image = await readImageFile(file);
      const element = createRasterImageElement(image.dataUrl, image.width, image.height, canvasObj.activeLayerId, image.name, {
        targetWidth: canvasObj.width,
        targetHeight: canvasObj.height,
      });
      canvasObj.addElement(element);
      canvasObj.setSelection([element.id]);
      setStatus('Изображение вставлено');
      commit();
    } catch (err) {
      console.error(err);
      alert(err.message);
    }
  };

const onTrace = async (file, options) => {
    try {
      setStatus('Трассировка изображения…');
      console.info('[trace] readImageFile...');
      const image = await readImageFile(file);
      console.info('[trace] image loaded', { width: image.width, height: image.height });
      const traced = await traceRasterToElements(image.dataUrl, {
        ...options,
        targetWidth: canvasObj.width,
        targetHeight: canvasObj.height,
      });
      traced.forEach((element) => canvasObj.addElement({ ...element, layer: canvasObj.activeLayerId }));
      if (traced.length) canvasObj.setSelection(traced.map((element) => element.id));
      setDialog(null);
      setStatus(`Трассировано контуров: ${traced.length}`);
      commit();
    } catch (err) {
      console.error(err);
      alert(err.message);
    }
  };

const applyNewDocument = ({ width, height, unit }) => {
    canvasObj.newDocument(width, height, unit);
    setDocSize({ width, height, unit });
    setView({ x: 0, y: 0, zoom: 1 });
    sync();
    pushHistory();
    setDialog(null);
    setStatus('Создан новый холст');
  };

const applyResizeDocument = ({ width, height, unit }) => {
    canvasObj.width = width;
    canvasObj.height = height;
    canvasObj.unit = unit;
    setDocSize({ width, height, unit });
    sync();
    pushHistory();
    setDialog(null);
    setStatus('Размер холста изменён');
  };

  return { exportSvg, doExportRaster, doExportPdf, onImportFile, confirmImport, onInsertImage, onTrace, applyNewDocument, applyResizeDocument };
}
