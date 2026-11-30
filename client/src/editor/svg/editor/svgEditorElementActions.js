import { makeCircularTextPath, textToPathData } from '../svgText';
import { shapeToPathD } from '../svgUtils';

export function createElementActions(ctx) {
  const { canvasObj, selected, docSize, setStatus, commit } = ctx;

const onTextToPath = async () => {
    if (!selected || selected.type !== 'text') return;
    if (selected.textPath?.href) {
      setStatus('Сначала снимите привязку к пути, затем преобразуйте в контуры');
      alert('Текст по пути нельзя напрямую преобразовать в контуры. Снимите привязку к пути («Обычный текст») или экспортируйте результат через SVG/PDF.');
      return;
    }
    setStatus('Преобразование текста в контуры…');
    try {
      const d = await textToPathData(selected.text, {
        x: Number(selected.attrs.x) || 0,
        y: Number(selected.attrs.y) || 0,
        fontSize: Number(selected.attrs.fontSize) || 24,
        fontFamily: selected.attrs.fontFamily || 'Roboto',
        letterSpacing: Number(selected.attrs.letterSpacing) || 0,
        textAlign: selected.attrs.textAlign || 'start',
      });
      if (!d) return;
      const path = canvasObj.addElement({
        type: 'path',
        layer: selected.layer,
        groupId: selected.groupId,
        attrs: {
          d,
          fill: selected.attrs.fill || '#d4d4d4',
          stroke: selected.attrs.stroke || 'none',
          strokeWidth: selected.attrs.strokeWidth ?? 1,
        },
        transform: { ...selected.transform },
        name: 'Текстовые контуры',
      });
      canvasObj.removeElement(selected.id);
      canvasObj.setSelection([path.id]);
      setStatus('Текст преобразован в контуры');
      commit();
    } catch (e) {
      console.error(e);
      setStatus('Не удалось преобразовать текст');
      alert(e.message);
    }
  };

const onCircularText = (radiusInput) => {
    if (!selected || selected.type !== 'text') {
      setStatus('Выберите текстовый элемент');
      return;
    }
    const radius = Math.max(20, Number(radiusInput) || Math.min(docSize.width, docSize.height) / 4);
    const cx = Number(selected.attrs.x) || docSize.width / 2;
    const cy = Number(selected.attrs.y) || docSize.height / 2;
    const d = makeCircularTextPath(cx, cy, radius);
    const prevHref = selected.textPath?.href || '';
    const prevHelper = prevHref.startsWith('#')
      ? canvasObj.elements.find((el) => `#${el.id}` === prevHref && el.helper && el.helperFor === selected.id)
      : null;
    const circleHelper = prevHelper && !prevHelper.helperTarget
      ? prevHelper
      : canvasObj.elements.find((el) => el.helper && el.helperFor === selected.id && !el.helperTarget);

    let helper = circleHelper;
    if (helper) {
      canvasObj.updateElement(helper.id, {
        attrs: { ...helper.attrs, d, fill: 'none', stroke: 'none' },
        transform: { originX: cx, originY: cy },
        layer: selected.layer || helper.layer,
      });
    } else {
      if (prevHelper) canvasObj.removeElement(prevHelper.id);
      helper = canvasObj.addElement({
        type: 'path',
        layer: selected.layer || canvasObj.activeLayerId,
        attrs: { d, fill: 'none', stroke: 'none' },
        transform: { originX: cx, originY: cy },
        helper: true,
        helperFor: selected.id,
        name: 'Окружность для текста',
      });
    }

    canvasObj.updateElement(selected.id, {
      textPath: { href: `#${helper.id}`, startOffset: selected.textPath?.startOffset || '0%' },
    });
    setStatus(`Текст размещён по окружности (R=${Math.round(radius)})`);
    commit();
  };

const onTextPathChange = (href, startOffset) => {
    if (!selected || selected.type !== 'text') return;

    // Удаляем предыдущий автосозданный helper для этого текста, если он больше не нужен.
    const prevHref = selected.textPath?.href || '';
    const prevHelper = prevHref.startsWith('#')
      ? canvasObj.elements.find((el) => `#${el.id}` === prevHref && el.helper && el.helperFor === selected.id)
      : null;

    if (!href) {
      if (prevHelper) canvasObj.removeElement(prevHelper.id);
      canvasObj.updateElement(selected.id, { textPath: null });
      commit();
      return;
    }

    const targetId = href.replace(/^#/, '');
    const target = canvasObj.getElement(targetId);
    if (!target) return;

    let pathHref = href;
    if (target.type !== 'path') {
      const d = shapeToPathD(target);
      if (!d) {
        setStatus('Не удалось привязать текст к выбранной фигуре');
        return;
      }
      if (prevHelper) {
        canvasObj.updateElement(prevHelper.id, {
          attrs: { d, fill: 'none', stroke: 'none' },
          transform: { ...target.transform },
          layer: target.layer || selected.layer,
          helperTarget: targetId,
        });
        pathHref = `#${prevHelper.id}`;
      } else {
        const helper = canvasObj.addElement({
          type: 'path',
          layer: target.layer || selected.layer,
          attrs: { d, fill: 'none', stroke: 'none' },
          transform: { ...target.transform },
          helper: true,
          helperFor: selected.id,
          helperTarget: targetId,
          name: 'Путь для текста',
        });
        pathHref = `#${helper.id}`;
      }
    } else if (prevHelper && prevHelper.id !== target.id) {
      canvasObj.removeElement(prevHelper.id);
    }

    canvasObj.updateElement(selected.id, {
      textPath: { href: pathHref, startOffset: startOffset || '0%' },
    });
    setStatus('Текст привязан к пути');
    commit();
  };

const addTextOnPath = (targetElement) => {
    const target = targetElement || selected;
    if (!target) return;
    const d = shapeToPathD(target);
    if (!d) {
      setStatus('Выбранный объект нельзя использовать как путь');
      return;
    }
    const textValue = prompt('Введите текст', 'Текст по пути');
    if (textValue == null) return;

    const textEl = canvasObj.addElement({
      type: 'text',
      layer: target.layer || canvasObj.activeLayerId,
      attrs: { fill: '#d4d4d4', stroke: 'none', x: 0, y: 0, fontSize: 24, fontFamily: 'Roboto', textAlign: 'start', letterSpacing: 0 },
      text: textValue || 'Текст',
      name: 'Текст по пути',
    });

    let pathHref = `#${target.id}`;
    if (target.type !== 'path') {
      const helper = canvasObj.addElement({
        type: 'path',
        layer: target.layer || canvasObj.activeLayerId,
        attrs: { d, fill: 'none', stroke: 'none' },
        transform: { ...target.transform },
        helper: true,
        helperFor: textEl.id,
        helperTarget: target.id,
        name: 'Путь для текста',
      });
      pathHref = `#${helper.id}`;
    }

    canvasObj.updateElement(textEl.id, { textPath: { href: pathHref, startOffset: '0%' } });
    canvasObj.setSelection([textEl.id]);
    setStatus('Текст добавлен по контуру');
    commit();
  };

const updateText = (text) => {
    if (!selected) return;
    canvasObj.updateElement(selected.id, { text });
    commit(true);
  };

const flipH = () => {
    if (!selected) return;
    canvasObj.updateElement(selected.id, { transform: { scaleX: -(selected.transform?.scaleX ?? 1) } });
    commit();
  };

const flipV = () => {
    if (!selected) return;
    canvasObj.updateElement(selected.id, { transform: { scaleY: -(selected.transform?.scaleY ?? 1) } });
    commit();
  };

const saveEffects = (effects) => {
    if (!selected) return;
    canvasObj.updateElement(selected.id, { effects });
    setStatus('??????? ?????????');
    commit();
  };

const saveAnimations = (animations) => {
    if (!selected) return;
    canvasObj.updateElement(selected.id, { animations });
    setStatus('???????? ?????????');
    commit();
  };

  return { onTextToPath, onCircularText, onTextPathChange, addTextOnPath, updateText, flipH, flipV, saveEffects, saveAnimations };
}
