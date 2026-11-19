import {exec,rows} from './db.js';
// Pagos al personal (tabla nueva), su categoría de egreso y el contador de la serie de recibos.
// Aditiva e idempotente: no modifica ni elimina registros existentes.
export const STAFF_CATEGORY='Pago al personal';
export const STAFF_RECEIPT={tipo:'Recibo de pago',serie:'PER'} as const;
export async function migrateStaffPayments(){
 const version='20261119_pagos_personal';
 if((await rows('SELECT 1 FROM dentino_migrations WHERE version=?',[version])).length)return;
 await exec(`CREATE TABLE IF NOT EXISTS pagos_personal (
  id_pago_personal INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  id_empleado INT NOT NULL,
  fecha_pago DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  concepto ENUM('Sueldo','Adelanto','Bono','Comisión','Otro') NOT NULL,
  monto DECIMAL(10,2) NOT NULL,
  metodo_pago VARCHAR(25) NOT NULL,
  observaciones TEXT NULL,
  id_movimiento INT NOT NULL,
  anulado TINYINT(1) NOT NULL DEFAULT 0,
  motivo_anulacion VARCHAR(500) NULL,
  anulado_por INT NULL,
  fecha_anulacion DATETIME NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_pago_personal_movimiento (id_movimiento),
  KEY idx_pago_personal_empleado_fecha (id_empleado,fecha_pago),
  KEY idx_pago_personal_fecha (fecha_pago),
  CONSTRAINT chk_pago_personal_monto CHECK (monto>0),
  CONSTRAINT fk_pago_personal_empleado FOREIGN KEY (id_empleado) REFERENCES usuarios(id_usuario) ON DELETE RESTRICT,
  CONSTRAINT fk_pago_personal_movimiento FOREIGN KEY (id_movimiento) REFERENCES caja_movimientos(id_movimiento) ON DELETE RESTRICT,
  CONSTRAINT fk_pago_personal_anulado_por FOREIGN KEY (anulado_por) REFERENCES usuarios(id_usuario) ON DELETE RESTRICT
 ) ENGINE=InnoDB CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
 if(!(await rows("SELECT 1 FROM categorias_movimientos WHERE nombre_categoria=? AND tipo_movimiento='Egreso'",[STAFF_CATEGORY])).length)
  await exec("INSERT INTO categorias_movimientos(nombre_categoria,tipo_movimiento,descripcion,color,estado) VALUES (?,'Egreso','Sueldos, adelantos, bonos y comisiones del personal','#8a5a44','Activo')",[STAFF_CATEGORY]);
 await exec('INSERT IGNORE INTO comprobantes_correlativos(tipo_comprobante,serie,ultimo) VALUES (?,?,0)',[STAFF_RECEIPT.tipo,STAFF_RECEIPT.serie]);
 await exec('INSERT INTO dentino_migrations(version) VALUES (?)',[version]);
}
