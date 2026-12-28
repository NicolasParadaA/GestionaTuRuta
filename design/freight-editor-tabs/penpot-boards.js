async function buildTripEditorBoards(penpot, settle) {
  const color = {
    page: '#f9fafb', surface: '#ffffff', ink: '#111827', secondary: '#4b5563', muted: '#6b7280',
    border: '#e5e7eb', field: '#d1d5db', blue: '#2563eb', blueSoft: '#eff6ff', blueText: '#1d4ed8',
    graySoft: '#f3f4f6', amberSoft: '#fffbeb', amber: '#b45309'
  };
  const tabs = ['Datos del flete', 'Combustible y odómetro', 'Gastos del flete', 'Abonos del flete'];
  const boards = [];

  function append(parent, shape, x, y, width, height) {
    parent.appendChild(shape);
    shape.parentX = x;
    shape.parentY = y;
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
  function field(parent, title, value, x, y, width) {
    label(parent, title, x, y, width, 18, 12, color.ink, 500);
    rectangle(parent, x, y + 22, width, 48, color.surface, color.field, 6);
    label(parent, value, x + 12, y + 34, width - 24, 24, 14, value === 'Por completar' ? color.muted : color.ink, 400);
  }
  function card(parent, title, x, y, width, height) {
    rectangle(parent, x, y, width, height, color.surface, color.border, 12);
    label(parent, title, x + 16, y + 14, width - 32, 24, 16, color.ink, 700);
  }
  function button(parent, title, x, y, width, primary) {
    rectangle(parent, x, y, width, 48, primary ? color.blue : color.surface, primary ? color.blue : color.field, 6);
    label(parent, title, x + 8, y + 8, width - 16, 32, 14, primary ? color.surface : color.blueText, 700).align = 'center';
  }
  function tabsView(parent, active, x, y, width, mobile) {
    const gap = 8;
    const cols = mobile ? 2 : 4;
    const cellW = (width - gap * (cols - 1)) / cols;
    const cellH = 48;
    tabs.forEach(function (title, index) {
      const col = mobile ? index % 2 : index;
      const row = mobile ? Math.floor(index / 2) : 0;
      const tx = x + col * (cellW + gap);
      const ty = y + row * (cellH + gap);
      const selected = active === index;
      const hitArea = rectangle(parent, tx, ty, cellW, cellH, selected ? color.blue : color.surface, selected ? color.blue : color.border, 6);
      hitArea.name = 'Tab · ' + title;
      const tabText = label(parent, title, tx + 6, ty + 4, cellW - 12, cellH - 8, mobile ? 12 : 13, selected ? color.surface : color.secondary, selected ? 700 : 500);
      tabText.name = 'Texto · ' + title;
      tabText.align = 'center';
    });
  }
  function record(parent, title, detail, amount, x, y, width, height) {
    rectangle(parent, x, y, width, height, color.graySoft, color.border, 8);
    label(parent, title, x + 12, y + 8, width - 24, 20, 13, color.ink, 700);
    label(parent, detail, x + 12, y + 32, width - 24, 20, 12, color.secondary, 400);
    if (amount) label(parent, amount, x + 12, y + height - 30, width - 24, 20, 14, color.ink, 600);
  }

  function screen(mode, active, width, originX, originY) {
    const mobile = width === 390;
    const height = mobile ? 1240 : 1000;
    const margin = mobile ? 16 : 0;
    const contentWidth = mobile ? width - margin * 2 : 1152;
    const contentX = mobile ? margin : (width - contentWidth) / 2;
    const board = penpot.createBoard();
    board.name = (mode === 'create' ? 'Crear' : 'Editar') + ' · ' + width + 'px · ' + tabs[active];
    board.fills = [{ fillColor: color.page, fillOpacity: 1 }];
    penpot.currentPage.root.appendChild(board);
    board.x = originX;
    board.y = originY;
    board.resize(width, height);
    boards.push(board);

    if (!mobile) {
      rectangle(board, 0, 0, width, 64, color.surface, color.border, 0);
      label(board, 'GestionaTuRuta', 144, 17, 210, 30, 20, color.ink, 700);
      label(board, 'Inicio     Nuevo flete     Mis fletes     Gastos     Utilidad', 710, 17, 580, 30, 14, color.secondary, 500);
    } else {
      rectangle(board, 0, 0, width, 68, color.surface, color.border, 0);
      label(board, '‹', 16, 18, 28, 32, 24, color.ink, 500);
    }
    const titleY = mobile ? 19 : 88;
    label(board, mode === 'create' ? 'Nuevo flete' : 'Editar flete', contentX + (mobile ? 36 : 0), titleY, contentWidth - (mobile ? 154 : 140), 30, mobile ? 20 : 24, color.ink, 700);
    const status = mode === 'create' ? 'En borrador' : 'En ruta';
    rectangle(board, contentX + contentWidth - 110, titleY + 2, 110, 26, mode === 'create' ? color.graySoft : color.blueSoft, null, 13);
    label(board, status, contentX + contentWidth - 104, titleY + 4, 100, 22, 11, mode === 'create' ? color.secondary : color.blueText, 600);

    const tabsY = mobile ? 80 : titleY + 42;
    tabsView(board, active, contentX, tabsY, contentWidth, mobile);
    const top = tabsY + (mobile ? 104 : 56);
    const footerHeight = mobile ? 116 : 64;
    const footerY = height - footerHeight;
    const usableW = contentWidth - 32;
    const innerX = contentX + 16;

    if (active === 0) {
      const cardY = top + 12;
      const cardH = mobile ? 800 : 500;
      card(board, 'Datos del flete', contentX, cardY, contentWidth, cardH);
      const fields = mode === 'create' ? [
        ['Fecha de inicio', 'Seleccionar fecha'], ['Fecha de entrega', 'Seleccionar fecha'],
        ['Guía', 'Ingresar guía'], ['Recorrido', 'Ingresar recorrido'], ['Producto', 'Ingresar producto'],
        ['Peso (toneladas)', 'Ingresar peso'], ['Horas', 'Ingresar horas'], ['Valor del flete', 'Ingrese valor del flete']
      ] : [
        ['Fecha de inicio', '12-05-2026'], ['Fecha de entrega', '14-05-2026'], ['Guía', 'G-2048'],
        ['Recorrido', 'Puerto Norte → Bodega Central'], ['Producto', 'Harina de trigo'],
        ['Peso (toneladas)', '25,25 toneladas'], ['Horas', '8 h 30 min'], ['Valor del flete', '$840.000']
      ];
      const gap = mobile ? 0 : 16;
      const fieldW = mobile ? usableW : (usableW - gap) / 2;
      const rowGap = 78;
      fields.forEach(function (item, index) {
        const col = mobile ? 0 : index % 2;
        const row = mobile ? index : Math.floor(index / 2);
        field(board, item[0], item[1], innerX + col * (fieldW + gap), cardY + 50 + row * rowGap, fieldW);
      });
      const obsY = cardY + (mobile ? 50 + 8 * rowGap : 50 + 4 * rowGap);
      label(board, 'Observaciones', innerX, obsY, usableW, 18, 12, color.ink, 500);
      rectangle(board, innerX, obsY + 22, usableW, 56, color.surface, color.field, 6);
      label(board, mode === 'create' ? 'Agregar observaciones (opcional)' : 'Entregar antes de las 16:00', innerX + 12, obsY + 34, usableW - 24, 28, 13, mode === 'create' ? color.muted : color.ink, 400);
      if (mode === 'edit') label(board, 'Arriendo de rampla (13%)  $109.200   ·   Comisión (10%)  $73.080', innerX, obsY + 84, usableW, 24, 12, color.secondary, 500);
    } else if (active === 1) {
      const cardY = top + 12;
      const cardH = 500;
      card(board, 'Combustible y odómetro', contentX, cardY, contentWidth, cardH);
      field(board, 'Odómetro inicial (km)', mode === 'create' ? 'Por completar' : '184.320', innerX, cardY + 50, usableW);
      field(board, 'Odómetro final (km)', mode === 'create' ? 'Por completar' : '184.875', innerX, cardY + 128, usableW);
      if (mode === 'create') record(board, 'Carga 1', 'Sin cargas registradas todavía.', '', innerX, cardY + 214, usableW, 72);
      else {
        record(board, 'Carga 1', 'Litros 325,25 L  ·  Monto $521.760  ·  Método Shell', '', innerX, cardY + 214, usableW, 82);
      }
      label(board, mode === 'create' ? 'Total de litros  0,00 L' : 'Total de litros  325,25 L', innerX, cardY + 316, usableW, 22, 13, color.ink, 600);
      button(board, 'Agregar otra carga', innerX, cardY + 352, usableW, false);
    } else if (active === 2 || active === 3) {
      const isExpense = active === 2;
      const title = isExpense ? 'Gastos del flete' : 'Abonos del flete';
      const cardY = top + 12;
      card(board, title, contentX, cardY, contentWidth, 340);
      const addText = isExpense ? (mobile ? 'Agregar otro gasto' : 'Agregar gasto') : (mobile ? 'Agregar otro abono' : 'Agregar abono');
      if (mode === 'create') {
        record(board, isExpense ? 'Sin gastos registrados' : 'Sin abonos registrados', isExpense ? 'Los gastos se asocian a este flete.' : 'Puedes anotarlos durante el avance del flete.', '', innerX, cardY + 54, usableW, 72);
        button(board, addText, innerX, cardY + 146, usableW, false);
      } else {
        record(board, isExpense ? 'Gasto 1 · 14-05-2026' : 'Abono 1 · 12-05-2026', isExpense ? 'Peaje Ruta 5' : 'Combustible y viático', isExpense ? '$24.500' : '$100.000', innerX, cardY + 54, usableW, 104);
        button(board, addText, innerX, cardY + 178, usableW, false);
      }
    }

    rectangle(board, 0, footerY, width, footerHeight, color.surface, color.border, 0);
    if (mobile) {
      button(board, 'Guardar avance', contentX, footerY + 8, contentWidth, true);
      if (mode === 'edit') button(board, 'Terminar flete', contentX, footerY + 60, contentWidth, false);
    } else {
      const saveW = mode === 'edit' ? 190 : 220;
      const finishW = 190;
      const gap = 12;
      const total = mode === 'edit' ? saveW + gap + finishW : saveW;
      const start = (width - total) / 2;
      button(board, 'Guardar avance', start, footerY + 8, saveW, true);
      if (mode === 'edit') button(board, 'Terminar flete', start + saveW + gap, footerY + 8, finishW, false);
    }
  }

  const rows = [
    { mode: 'create', width: 390, x: 0, y: 0 },
    { mode: 'edit', width: 390, x: 0, y: 1320 },
    { mode: 'create', width: 1440, x: 0, y: 2640 },
    { mode: 'edit', width: 1440, x: 0, y: 3700 }
  ];
  for (const row of rows) {
    for (let active = 0; active < tabs.length; active += 1) {
      screen(row.mode, active, row.width, row.x + active * (row.width + 48), row.y);
      await settle();
    }
  }
  return boards;
}
