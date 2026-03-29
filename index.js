const express = require('express');
const cors    = require('cors');
const path    = require('path');
const sqlite3 = require('sqlite3').verbose();

const app  = express();
const PORT = 3000;
const DB_PATH = './tareas.db';

// ─── Middlewares ──────────────────────────────────────────────────────────────
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// ─── Base de datos SQLite ─────────────────────────────────────────────────────
// Abre (o crea) el archivo tareas.db. Si no existe, lo crea y lo puebla.
function initDatabase() {
  console.log('  🗄️   Iniciando base de datos SQLite...');

  const db = new sqlite3.Database(DB_PATH, sqlite3.OPEN_READWRITE, (err) => {
    if (err && err.code === 'SQLITE_CANTOPEN') {
      // La BD no existe → la creamos
      db.close();
      crearBaseDeDatos();
    } else if (err) {
      console.error('  ❌  Error al abrir la BD:', err.message);
      process.exit(1);
    } else {
      console.log('  ✅  Base de datos existente cargada correctamente');
      db.close();
    }
  });
}

function crearBaseDeDatos() {
  console.log('  🔨  Creando nueva base de datos y tabla...');

  const db = new sqlite3.Database(DB_PATH, (err) => {
    if (err) {
      console.error('  ❌  Error al crear la BD:', err.message);
      return;
    }

    db.serialize(() => {
      // Crear tabla tareas
      db.exec(`
        CREATE TABLE IF NOT EXISTS tareas (
          id            INTEGER PRIMARY KEY AUTOINCREMENT,
          titulo        TEXT    NOT NULL,
          descripcion   TEXT    NOT NULL,
          prioridad     TEXT    NOT NULL DEFAULT 'media',
          completada    INTEGER NOT NULL DEFAULT 0,
          fechaCreacion TEXT    NOT NULL
        );

        INSERT INTO tareas (titulo, descripcion, prioridad, completada, fechaCreacion)
        VALUES
          ('Estudiar Express.js',  'Revisar la documentación oficial y hacer ejercicios prácticos', 'alta',  0, '2025-04-07'),
          ('Hacer ejercicio',      'Salir a correr 30 minutos por el parque',                       'media', 1, '2025-04-07'),
          ('Comprar despensa',     'Leche, huevos, pan, frutas y verduras',                         'baja',  0, '2025-04-08');
      `, (err) => {
        if (err) console.error('  ❌  Error al crear tabla:', err.message);
        else     console.log('  ✅  Tabla creada y datos iniciales insertados');
      });
    });

    db.close();
  });
}

// ─── Helper: abrir BD y obtener conexión ──────────────────────────────────────
function getDB() {
  return new sqlite3.Database(DB_PATH, (err) => {
    if (err) console.error('Error al conectar con la BD:', err.message);
  });
}

// ─── Helper: convertir completada (0/1 → boolean) ────────────────────────────
function mapTarea(row) {
  return { ...row, completada: row.completada === 1 };
}

// ═════════════════════════════════════════════════════════════════════════════
// RUTAS CRUD
// ═════════════════════════════════════════════════════════════════════════════

// ── GET /tareas — Leer TODAS las tareas ──────────────────────────────────────
app.get('/tareas', (req, res) => {
  const db = getDB();

  db.all('SELECT * FROM tareas ORDER BY id', (err, rows) => {
    if (err) {
      return res.status(500).json({ mensaje: 'Error al obtener las tareas', error: err.message });
    }
    const datos = rows.map(mapTarea);
    res.json({
      mensaje: 'Lista de tareas obtenida correctamente',
      total: datos.length,
      datos
    });
  });

  db.close();
});

// ── GET /tareas/:id — Leer UNA tarea ─────────────────────────────────────────
app.get('/tareas/:id', (req, res) => {
  const id = parseInt(req.params.id);
  const db = getDB();

  db.get('SELECT * FROM tareas WHERE id = ?', [id], (err, row) => {
    if (err)  return res.status(500).json({ mensaje: 'Error en la consulta', error: err.message });
    if (!row) return res.status(404).json({ mensaje: `No se encontró la tarea con id ${id}` });
    res.json({ mensaje: 'Tarea encontrada', datos: mapTarea(row) });
  });

  db.close();
});

// ── POST /tareas — Crear una nueva tarea ─────────────────────────────────────
app.post('/tareas', (req, res) => {
  const { titulo, descripcion, prioridad } = req.body;

  if (!titulo || !descripcion) {
    return res.status(400).json({ mensaje: 'Los campos titulo y descripcion son obligatorios' });
  }

  const prio          = prioridad || 'media';
  const fechaCreacion = new Date().toISOString().split('T')[0];
  const db            = getDB();

  db.run(
    'INSERT INTO tareas (titulo, descripcion, prioridad, completada, fechaCreacion) VALUES (?, ?, ?, 0, ?)',
    [titulo, descripcion, prio, fechaCreacion],
    function (err) {
      if (err) return res.status(500).json({ mensaje: 'Error al crear la tarea', error: err.message });

      // this.lastID contiene el ID generado por AUTOINCREMENT
      const nuevaTarea = {
        id: this.lastID,
        titulo,
        descripcion,
        prioridad: prio,
        completada: false,
        fechaCreacion
      };

      res.status(201).json({ mensaje: 'Tarea creada correctamente', datos: nuevaTarea });
    }
  );

  db.close();
});

// ── PUT /tareas/:id — Actualizar tarea completa ───────────────────────────────
app.put('/tareas/:id', (req, res) => {
  const id = parseInt(req.params.id);
  const { titulo, descripcion, prioridad, completada } = req.body;

  if (!titulo || !descripcion) {
    return res.status(400).json({ mensaje: 'Los campos titulo y descripcion son obligatorios' });
  }

  const db = getDB();

  // Primero verificar que existe
  db.get('SELECT * FROM tareas WHERE id = ?', [id], (err, row) => {
    if (err)  return res.status(500).json({ mensaje: 'Error en la consulta', error: err.message });
    if (!row) return res.status(404).json({ mensaje: `No se encontró la tarea con id ${id}` });

    const nuevaPrio  = prioridad  !== undefined ? prioridad  : row.prioridad;
    const nuevoComp  = completada !== undefined ? (completada ? 1 : 0) : row.completada;

    db.run(
      'UPDATE tareas SET titulo = ?, descripcion = ?, prioridad = ?, completada = ? WHERE id = ?',
      [titulo, descripcion, nuevaPrio, nuevoComp, id],
      (err2) => {
        if (err2) return res.status(500).json({ mensaje: 'Error al actualizar', error: err2.message });

        res.json({
          mensaje: 'Tarea actualizada correctamente',
          datos: {
            id,
            titulo,
            descripcion,
            prioridad: nuevaPrio,
            completada: nuevoComp === 1,
            fechaCreacion: row.fechaCreacion
          }
        });
      }
    );
  });

  db.close();
});

// ── PATCH /tareas/:id — Actualización parcial ─────────────────────────────────
app.patch('/tareas/:id', (req, res) => {
  const id = parseInt(req.params.id);
  const db = getDB();

  // Cargar tarea actual
  db.get('SELECT * FROM tareas WHERE id = ?', [id], (err, row) => {
    if (err)  return res.status(500).json({ mensaje: 'Error en la consulta', error: err.message });
    if (!row) return res.status(404).json({ mensaje: `No se encontró la tarea con id ${id}` });

    // Mezclar solo los campos enviados
    const titulo      = req.body.titulo      !== undefined ? req.body.titulo      : row.titulo;
    const descripcion = req.body.descripcion !== undefined ? req.body.descripcion : row.descripcion;
    const prioridad   = req.body.prioridad   !== undefined ? req.body.prioridad   : row.prioridad;
    const completada  = req.body.completada  !== undefined ? (req.body.completada ? 1 : 0) : row.completada;

    db.run(
      'UPDATE tareas SET titulo = ?, descripcion = ?, prioridad = ?, completada = ? WHERE id = ?',
      [titulo, descripcion, prioridad, completada, id],
      (err2) => {
        if (err2) return res.status(500).json({ mensaje: 'Error al actualizar', error: err2.message });

        res.json({
          mensaje: 'Tarea actualizada parcialmente',
          datos: { id, titulo, descripcion, prioridad, completada: completada === 1, fechaCreacion: row.fechaCreacion }
        });
      }
    );
  });

  db.close();
});

// ── DELETE /tareas/:id — Eliminar una tarea ───────────────────────────────────
app.delete('/tareas/:id', (req, res) => {
  const id = parseInt(req.params.id);
  const db = getDB();

  // Guardar datos antes de eliminar para retornarlos
  db.get('SELECT * FROM tareas WHERE id = ?', [id], (err, row) => {
    if (err)  return res.status(500).json({ mensaje: 'Error en la consulta', error: err.message });
    if (!row) return res.status(404).json({ mensaje: `No se encontró la tarea con id ${id}` });

    db.run('DELETE FROM tareas WHERE id = ?', [id], (err2) => {
      if (err2) return res.status(500).json({ mensaje: 'Error al eliminar', error: err2.message });
      res.json({ mensaje: 'Tarea eliminada correctamente', datos: mapTarea(row) });
    });
  });

  db.close();
});

// ── GET /api — Info de la API ─────────────────────────────────────────────────
app.get('/api', (req, res) => {
  res.json({
    nombre:  'API REST CRUD de Tareas con SQLite',
    version: '2.0.0',
    base_de_datos: 'SQLite3 — tareas.db',
    rutas: {
      'GET    /tareas':      'Obtener todas las tareas',
      'GET    /tareas/:id':  'Obtener una tarea por ID',
      'POST   /tareas':      'Crear una nueva tarea',
      'PUT    /tareas/:id':  'Actualizar una tarea completa',
      'PATCH  /tareas/:id':  'Actualizar campos especificos',
      'DELETE /tareas/:id':  'Eliminar una tarea'
    }
  });
});

// ─── Arranque del servidor ────────────────────────────────────────────────────
initDatabase();

app.listen(PORT, () => {
  console.log('');
  console.log('  ✅  Servidor corriendo en  http://localhost:' + PORT);
  console.log('  🌐  Interfaz web en        http://localhost:' + PORT + '/');
  console.log('  📡  API REST en            http://localhost:' + PORT + '/tareas');
  console.log('  🗄️   Base de datos         tareas.db (SQLite)');
  console.log('');
  console.log('  Presiona Ctrl+C para detener el servidor');
  console.log('');
});
