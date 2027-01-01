/**
 * Reproduce la página «T15 · Editor de fletes — 4 pasos» de Penpot.
 * Refleja el editor actual: StepSlider de cuatro pasos, campos vigentes de
 * combustible (fecha de carga, número de guía, método de pago), gastos y abonos
 * con selector deshabilitado, categorías actuales y descripción de Otros.
 */
async function buildTripEditorBoards(penpot, settle, options) {
  const settings = options || {};
  const color = {
    page: '#F9FAFB', surface: '#FFFFFF', ink: '#111827', secondary: '#4B5563', muted: '#6B7280',
    border: '#E5E7EB', field: '#D1D5DB', blue: '#2563EB', blueSoft: '#EFF6FF', blueText: '#1D4ED8',
    graySoft: '#F3F4F6', red: '#DC2626', amber: '#B45309', green: '#047857'
  };
  const steps = ['Datos del flete', 'Combustible y odómetro', 'Gastos del flete', 'Abonos del flete'];
  const boards = [];

  function place(shape, x, y) {
    if (typeof penpotUtils !== 'undefined' && penpotUtils.setParentXY) {
      penpotUtils.setParentXY(shape, x, y);
    } else {
      shape.parentX = x;
      shape.parentY = y;
    }
  }

  function append(parent, shape, x, y, width, height) {
    parent.appendChild(shape);
    place(shape, x, y);
    if (shape.type === 'text') shape.growType = 'fixed';
    shape.resize(width, height);
    return shape;
  }

  function rectangle(parent, x, y, width, height, fill, stroke, radius) {
    const shape = append(parent, penpot.createRectangle(), x, y, width, height);
    shape.fills = [{ fillColor: fill, fillOpacity: 1 }];
    shape.strokes = stroke ? [{ strokeColor: stroke, strokeOpacity: 1, strokeWidth: 1, strokeStyle: 'solid' }] : [];
    shape.borderRadius = radius || 0;
    return shape;
  }

  function label(parent, value, x, y, width, height, size, fill, weight) {
    const shape = append(parent, penpot.createText(value), x, y, width, height);
    shape.fills = [{ fillColor: fill, fillOpacity: 1 }];
    const font = penpot.fonts?.findByName('Roboto');
    if (font) {
      const variant = font.variants.find(item => item.fontWeight === String(weight || 400) && item.fontStyle === 'normal');
      font.applyToText(shape, variant);
    } else {
      shape.fontWeight = String(weight || 400);
    }
    shape.fontSize = String(size);
    shape.lineHeight = '1.25';
    shape.verticalAlign = 'center';
    return shape;
  }

  function field(parent, title, value, x, y, width, muted) {
    label(parent, title, x, y, width, 18, 12, color.ink, 500);
    rectangle(parent, x, y + 22, width, 48, color.surface, color.field, 6);
    label(parent, value, x + 12, y + 34, width - 24, 24, 14, muted ? color.muted : color.ink, 400);
  }

  function miniField(parent, title, value, x, y, width, muted) {
    label(parent, title, x, y, width, 16, 11, color.ink, 500);
    rectangle(parent, x, y + 20, width, 36, color.surface, color.field, 6);
    label(parent, value, x + 10, y + 28, width - 20, 20, 12, muted ? color.muted : color.ink, 400);
  }

  function card(parent, title, x, y, width, height, total) {
    rectangle(parent, x, y, width, height, color.surface, color.border, 12);
    label(parent, title, x + 16, y + 14, width - 150, 24, 16, color.ink, 700);
    if (total) label(parent, total, x + width - 140, y + 16, 124, 20, 13, color.blueText, 600).align = 'right';
  }

  function button(parent, title, x, y, width, primary) {
    rectangle(parent, x, y, width, 48, primary ? color.blue : color.surface, primary ? color.blue : color.field, 6);
    const text = label(parent, title, x + 8, y + 8, width - 16, 32, 14, primary ? color.surface : color.blueText, 700);
    text.align = 'center';
    text.verticalAlign = 'center';
  }

  function stepsView(parent, active, x, y, width, mobile) {
    label(parent, 'Paso ' + (active + 1) + ' de 4', x, y + 14, 140, 20, 13, color.secondary, 500);
    const size = 48;
    const nextX = x + width - size;
    const prevX = nextX - size - 8;
    rectangle(parent, prevX, y, size, size, color.surface, color.border, 6);
    const prev = label(parent, '‹', prevX, y + 8, size, 32, 22, color.secondary, 500);
    prev.align = 'center';
    rectangle(parent, nextX, y, size, size, color.surface, color.border, 6);
    const next = label(parent, '›', nextX, y + 8, size, 32, 22, color.ink, 700);
    next.align = 'center';

    const stepY = y + 56;
    const gap = 8;
    const widths = steps.map(function (title) {
      return Math.max(48, Math.round(title.length * 6.1) + 56);
    });
    const start = mobile ? active : 0;
    let cursor = x;
    for (let index = start; index < steps.length; index += 1) {
      const pillW = widths[index];
      if (mobile && index > start && cursor + pillW > x + width) break;
      const selected = index === active;
      rectangle(parent, cursor, stepY, pillW, 48, selected ? color.blue : color.surface, selected ? color.blue : color.border, 6);
      rectangle(parent, cursor + 12, stepY + 12, 24, 24, selected ? color.blueText : color.graySoft, null, 12);
      const number = label(parent, String(index + 1), cursor + 12, stepY + 12, 24, 24, 12, selected ? color.surface : color.secondary, 700);
      number.align = 'center';
      const stepLabel = label(
        parent,
        steps[index],
        cursor + 44,
        stepY + 4,
        pillW - 54,
        40,
        mobile ? 11 : 13,
        selected ? color.surface : color.secondary,
        selected ? 700 : 500
      );
      stepLabel.verticalAlign = 'center';
      cursor += pillW + gap;
    }
    const barY = stepY + 56;
    rectangle(parent, x, barY, width, 4, color.graySoft, null, 2);
    rectangle(parent, x, barY, width * ((active + 1) / 4), 4, color.blue, null, 2);
  }

  function dataFields(mode) {
    return mode === 'create' ? [
      ['Fecha', 'dd-mm-aaaa'], ['Fecha de entrega', 'dd-mm-aaaa'],
      ['Valor del flete', 'Ingresa el valor del flete'], ['N.º de guía', 'Por completar'],
      ['Origen', 'Ej.: Maipú'], ['Destino', 'Por completar'],
      ['Producto', 'ca-24 Asfalto'], ['Toneladas', 'Por completar'],
      ['Hora de salida', '--:--'], ['Hora de llegada', '--:--']
    ] : [
      ['Fecha', '12-05-2026'], ['Fecha de entrega', '14-05-2026'],
      ['Valor del flete', '$840.000'], ['N.º de guía', 'G-2048'],
      ['Origen', 'Puerto Norte'], ['Destino', 'Bodega Central'],
      ['Producto', 'Harina de trigo'], ['Toneladas', '25,25'],
      ['Hora de salida', '05:40'], ['Hora de llegada', '07:15']
    ];
  }

  function fuelRecord(parent, mode, x, y, width, mobile) {
    const isEdit = mode === 'edit';
    const recordH = mobile ? 280 : 238;
    rectangle(parent, x, y, width, recordH, color.graySoft, color.border, 8);
    label(parent, 'Carga 1', x + 12, y + 10, 100, 18, 12, color.ink, 700);
    const remove = label(parent, 'Eliminar carga 1', x + width - 128, y + 10, 116, 18, 11, color.red, 500);
    remove.align = 'right';
    const cols = mobile ? 2 : 3;
    const gap = 10;
    const fieldW = (width - 24 - gap * (cols - 1)) / cols;
    const pairs = [
      ['Fecha de carga', isEdit ? '12-05-2026' : 'dd-mm-aaaa', !isEdit],
      ['Número de guía', isEdit ? '1842001' : 'Por completar', !isEdit],
      ['Método de pago', isEdit ? 'Shell (crédito)' : 'Selecciona el método de pago', !isEdit],
      ['Odómetro carga (km)', isEdit ? '184.500' : 'Por completar', !isEdit],
      ['Litros', isEdit ? '325,25' : 'Por completar', !isEdit],
      ['Monto (CLP)', isEdit ? '$521.760' : 'Por completar', !isEdit]
    ];
    pairs.forEach(function (item, index) {
      const col = index % cols;
      const row = Math.floor(index / cols);
      miniField(parent, item[0], item[1], x + 12 + col * (fieldW + gap), y + 38 + row * 66, fieldW, item[2]);
    });
    label(
      parent,
      isEdit ? 'Total de litros  325,25 L' : 'Total de litros  0,00 L',
      x + 12,
      y + recordH - 30,
      width - 24,
      20,
      13,
      color.ink,
      600
    );
    return recordH;
  }

  function record(parent, spec, x, y, width, mobile) {
    const isOther = spec.category === 'Otros';
    const rowH = mobile ? (isOther ? 252 : 170) : 92;
    rectangle(parent, x, y, width, rowH, color.graySoft, color.border, 8);
    label(
      parent,
      spec.title + ' · ' + spec.date,
      x + 12,
      y + 10,
      width - 120,
      18,
      12,
      color.ink,
      700
    );
    const remove = label(parent, 'Eliminar ' + spec.kind.toLowerCase() + ' 1', x + width - 120, y + 10, 108, 18, 11, color.red, 500);
    remove.align = 'right';
    if (mobile) {
      const full = width - 24;
      miniField(parent, 'Categoría', spec.category || 'Selecciona una categoría', x + 12, y + 36, full, !spec.category);
      if (isOther) {
        miniField(parent, 'Descripción de Otros', spec.description || 'Descripción', x + 12, y + 102, full, !spec.description);
        label(parent, 'De 1 a 120 caracteres.', x + 12, y + 160, full, 16, 10, color.muted, 400);
        miniField(parent, 'Monto (CLP)', spec.amount || 'Por completar', x + 12, y + 184, full, !spec.amount);
      } else {
        miniField(parent, 'Monto (CLP)', spec.amount || 'Por completar', x + 12, y + 102, full, !spec.amount);
      }
    } else {
      const avail = width - 140;
      const cols = isOther ? 3 : 2;
      const gap = 10;
      const fieldW = (avail - gap * (cols - 1)) / cols;
      miniField(parent, 'Categoría', spec.category || 'Selecciona una categoría', x + 12, y + 24, fieldW, !spec.category);
      if (isOther) {
        miniField(parent, 'Descripción de Otros', spec.description || 'Descripción', x + 12 + fieldW + gap, y + 24, fieldW, !spec.description);
        miniField(parent, 'Monto (CLP)', spec.amount || 'Por completar', x + 12 + 2 * (fieldW + gap), y + 24, fieldW, !spec.amount);
      } else {
        miniField(parent, 'Monto (CLP)', spec.amount || 'Por completar', x + 12 + fieldW + gap, y + 24, fieldW, !spec.amount);
      }
    }
    return rowH;
  }

  function screen(mode, active, width, originX, originY) {
    const mobile = width === 390;
    const height = mobile ? 1240 : 1000;
    const margin = mobile ? 16 : 0;
    const contentWidth = mobile ? width - margin * 2 : 1152;
    const contentX = mobile ? margin : (width - contentWidth) / 2;
    const board = penpot.createBoard();
    board.name = (mode === 'create' ? 'Crear' : 'Editar') + ' · ' + width + 'px · ' + steps[active];
    board.fills = [{ fillColor: color.page, fillOpacity: 1 }];
    penpot.currentPage.root.appendChild(board);
    board.x = originX;
    board.y = originY;
    board.resize(width, height);
    boards.push(board);

    if (!mobile) {
      rectangle(board, 0, 0, width, 64, color.surface, color.border, 0);
      label(board, 'GestionaTuRuta', 144, 17, 210, 30, 20, color.ink, 700);
      label(board, 'Menú inicio     Ver mis fletes     Ver mis gastos     Créditos     Utilidad', 600, 17, 700, 30, 14, color.secondary, 500);
    } else {
      rectangle(board, 0, 0, width, 68, color.surface, color.border, 0);
      label(board, '‹', 16, 18, 28, 32, 24, color.ink, 500);
    }

    const titleY = mobile ? 19 : 88;
    label(board, mode === 'create' ? 'Nuevo flete' : 'Editar flete', contentX + (mobile ? 36 : 0), titleY, contentWidth - (mobile ? 154 : 420), 30, mobile ? 20 : 24, color.ink, 700);
    const status = mode === 'create' ? 'En borrador' : 'En ruta';
    if (mobile) {
      rectangle(board, contentX + contentWidth - 110, titleY + 2, 110, 26, mode === 'create' ? color.graySoft : color.blueSoft, null, 13);
      label(board, status, contentX + contentWidth - 104, titleY + 4, 100, 22, 11, mode === 'create' ? color.secondary : color.blueText, 600);
    } else {
      const saveW = 170;
      const finishW = 160;
      const actionsX = contentX + contentWidth - (saveW + 12 + finishW);
      rectangle(board, actionsX - 104, titleY + 8, 92, 26, mode === 'create' ? color.graySoft : color.blueSoft, null, 13);
      const statusText = label(board, status, actionsX - 98, titleY + 10, 80, 22, 11, mode === 'create' ? color.secondary : color.blueText, 600);
      statusText.align = 'center';
      button(board, 'Guardar avance', actionsX, titleY - 4, saveW, true);
      if (mode === 'edit') button(board, 'Terminar flete', actionsX + saveW + 12, titleY - 4, finishW, false);
    }

    const stepsY = mobile ? 80 : titleY + 42;
    stepsView(board, active, contentX, stepsY, contentWidth, mobile);
    const top = stepsY + 136;
    const footerHeight = mobile ? 116 : 0;
    const footerY = height - footerHeight;
    const usableW = contentWidth - 32;
    const innerX = contentX + 16;

    if (active === 0) {
      const cardY = top + 12;
      const cardH = mobile ? 800 : 560;
      card(board, 'Datos del flete', contentX, cardY, contentWidth, cardH);
      const fields = dataFields(mode);
      const gap = mobile ? 0 : 16;
      const fieldW = mobile ? usableW : (usableW - gap) / 2;
      const cols = mobile ? 1 : 2;
      const rowGap = mobile ? 64 : 66;
      fields.forEach(function (item, index) {
        const col = index % cols;
        const row = Math.floor(index / cols);
        const placeholder = mode === 'create' && (item[1] === 'Por completar' || item[1] === 'dd-mm-aaaa' || item[1] === 'Ej.: Maipú' || item[1] === '--:--' || item[1] === 'Ingresa el valor del flete');
        field(board, item[0], item[1], innerX + col * (fieldW + gap), cardY + 50 + row * rowGap, fieldW, placeholder);
      });
      const rows = Math.ceil(fields.length / cols);
      const obsY = cardY + 50 + rows * rowGap + 4;
      label(board, 'Observaciones', innerX, obsY, usableW, 18, 12, color.ink, 500);
      rectangle(board, innerX, obsY + 22, usableW, 56, color.surface, color.field, 6);
      label(board, mode === 'create' ? 'Agregar observaciones (opcional)' : 'Entregar antes de las 16:00', innerX + 12, obsY + 34, usableW - 24, 28, 13, mode === 'create' ? color.muted : color.ink, 400);
    } else if (active === 1) {
      const cardY = top + 12;
      const cardH = mobile ? 760 : 480;
      const isEdit = mode === 'edit';
      card(board, 'Combustible y odómetro', contentX, cardY, contentWidth, cardH);
      if (mobile) {
        field(board, 'Odómetro inicial (km)', isEdit ? '184.320' : 'Por completar', innerX, cardY + 50, usableW, !isEdit);
        field(board, 'Odómetro final (km)', isEdit ? '184.875' : 'Por completar', innerX, cardY + 128, usableW, !isEdit);
        label(board, isEdit ? 'Rendimiento  3,48 km/L' : 'Rendimiento  Se calcula con las cargas completas', innerX, cardY + 190, usableW, 22, 13, color.ink, 600);
        const recordY = cardY + 222;
        const recordH = fuelRecord(board, mode, innerX, recordY, usableW, true);
        button(board, 'Agregar otra carga', innerX, recordY + recordH + 12, usableW, false);
      } else {
        const fieldW = (usableW - 16) / 2;
        field(board, 'Odómetro inicial (km)', isEdit ? '184.320' : 'Por completar', innerX, cardY + 50, fieldW, !isEdit);
        field(board, 'Odómetro final (km)', isEdit ? '184.875' : 'Por completar', innerX + fieldW + 16, cardY + 50, fieldW, !isEdit);
        label(board, isEdit ? 'Rendimiento  3,48 km/L' : 'Rendimiento  Se calcula con las cargas completas', innerX, cardY + 126, usableW, 22, 13, color.ink, 600);
        const recordY = cardY + 158;
        const recordH = fuelRecord(board, mode, innerX, recordY, usableW, false);
        button(board, 'Agregar carga', innerX, recordY + recordH + 12, usableW, false);
      }
    } else {
      const isExpense = active === 2;
      const title = isExpense ? 'Gastos del flete' : 'Abonos del flete';
      const cardY = top + 12;
      const cardH = mobile ? 740 : 500;
      const isEdit = mode === 'edit';
      const total = isEdit ? (isExpense ? '$32.500' : '$150.000') : (isExpense ? '$0' : '$0');
      card(board, title, contentX, cardY, contentWidth, cardH, total);
      const rows = isEdit
        ? (isExpense
          ? [
            { kind: 'Gasto', title: 'Gasto 1', date: '14-05-2026', category: 'Peajes', amount: '$24.500' },
            { kind: 'Gasto', title: 'Gasto 2', date: '14-05-2026', category: 'Otros', description: 'Lavado', amount: '$8.000' }
          ]
          : [
            { kind: 'Abono', title: 'Abono 1', date: '12-05-2026', category: 'Combustible (efectivo)', amount: '$100.000' },
            { kind: 'Abono', title: 'Abono 2', date: '13-05-2026', category: 'Otros', description: 'Flete adicional', amount: '$50.000' }
          ])
        : [{ kind: isExpense ? 'Gasto' : 'Abono', title: isExpense ? 'Gasto 1' : 'Abono 1', date: '14-05-2026', category: '', amount: '' }];
      let y = cardY + 54;
      for (const row of rows) {
        const rowH = record(board, row, innerX, y, usableW, mobile);
        y += rowH + 12;
      }
      const addText = isExpense
        ? (mobile ? 'Agregar otro gasto' : 'Agregar gasto')
        : (mobile ? 'Agregar otro abono' : 'Agregar abono');
      button(board, addText, innerX, y, usableW, false);
    }

    if (mobile) {
      rectangle(board, 0, footerY, width, footerHeight, color.surface, color.border, 0);
      button(board, 'Guardar avance', contentX, footerY + 8, contentWidth, true);
      if (mode === 'edit') button(board, 'Terminar flete', contentX, footerY + 60, contentWidth, false);
    }
  }

  const rows = [
    { mode: 'create', width: 390, x: 0, y: 0 },
    { mode: 'edit', width: 390, x: 0, y: 1320 },
    { mode: 'create', width: 1440, x: 0, y: 2640 },
    { mode: 'edit', width: 1440, x: 0, y: 3700 }
  ];
  const rowIndexes = settings.rowIndexes || [0, 1, 2, 3];
  const stepIndexes = settings.steps || [0, 1, 2, 3];
  for (const rowIndex of rowIndexes) {
    const row = rows[rowIndex];
    if (!row) continue;
    for (const active of stepIndexes) {
      if (!steps[active]) continue;
      screen(row.mode, active, row.width, row.x + active * (row.width + 48), row.y);
      await settle();
    }
  }
  return boards;
}
