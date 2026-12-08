-- Initial seed data for Exquisiweb
SET NAMES utf8mb4;
USE exquisiweb;

-- Reset base tables before inserting test records
-- CHANGE: Also reset the new order tables so this script can be run many times.
SET FOREIGN_KEY_CHECKS = 0;
TRUNCATE TABLE detalle_orden;
TRUNCATE TABLE ordenes;
TRUNCATE TABLE platillo;
TRUNCATE TABLE usuario;
SET FOREIGN_KEY_CHECKS = 1;

-- CHANGE: Test users now use the rol column. The cashier account was removed (only 'cliente' and 'admin' exist).
-- Both passwords are real bcrypt hashes:
--   cliente@exquisiweb.com / Cliente123   (rol cliente)
--   admin@exquisiweb.com   / Admin123     (rol admin)
INSERT INTO usuario (nombre, rol, telefono, correo, contrasena) VALUES
  ('Cliente Prueba', 'cliente', '4491000001', 'cliente@exquisiweb.com', '$2a$10$1J0vFzBTaqNQhiX8hVde/uvaKnYPI.MX8DjFUH9SDP7xuc6WpigyS'),
  ('Administrador Prueba', 'admin', '4491000003', 'admin@exquisiweb.com', '$2a$10$xPDNvTK.tnhaPJ1LiNm/iOlhUXazhJcLHKhj7EW38ikoFB4HLXviK');

-- Initial product catalog matching menu categories (ids 1 to 9 in this order)
INSERT INTO platillo (nombre, tipo, precio, tiempo_preparacion, disponible) VALUES
  ('Taco de guisado', 'taco', 18.00, 3, TRUE),
  ('Taco de carne', 'taco', 22.00, 4, TRUE),
  ('Orden de tacos', 'taco', 55.00, 5, TRUE),
  ('Burrito sencillo', 'burrito', 45.00, 6, TRUE),
  ('Burrito especial', 'burrito', 60.00, 8, TRUE),
  ('Mollete sencillo', 'mollete', 30.00, 4, TRUE),
  ('Mollete especial', 'mollete', 42.00, 6, TRUE),
  ('Bebida', 'extra', 20.00, 3, TRUE),
  ('Acompanamiento', 'extra', 25.00, 4, TRUE);

-- CHANGE: Sample orders mixing guest (id_usuario NULL) and registered client, cash and transfer, different states.
--   EXQ-DEMO0001: guest,  cash,     Pendiente
--   EXQ-DEMO0002: client, transfer, En preparación (receipt seed-comprobante-2.png)
--   EXQ-DEMO0003: guest,  transfer, Listo          (receipt seed-comprobante-3.png)
-- The total is calculated below from the order details.
INSERT INTO ordenes (id_orden, folio, id_usuario, nombre_recoge, metodo_pago, comprobante_ruta, total, estado, fecha_hora) VALUES
  (1, 'EXQ-DEMO0001', NULL, 'Marcos (invitado)', 'efectivo',      NULL,                     0, 'Pendiente',      NOW() - INTERVAL 5 MINUTE),
  (2, 'EXQ-DEMO0002', 1,    'Cliente Prueba',    'transferencia', 'seed-comprobante-2.png', 0, 'En preparación', NOW() - INTERVAL 15 MINUTE),
  (3, 'EXQ-DEMO0003', NULL, 'Ana (invitada)',    'transferencia', 'seed-comprobante-3.png', 0, 'Listo',          NOW() - INTERVAL 30 MINUTE);

-- id_platillo: 2 Taco de carne, 4 Burrito sencillo, 5 Burrito especial, 7 Mollete especial, 8 Bebida
INSERT INTO detalle_orden (id_orden, id_platillo, cantidad, precio_unitario, subtotal) VALUES
  (1, 2, 2, 22.00, 44.00),
  (1, 8, 1, 20.00, 20.00),
  (2, 5, 1, 60.00, 60.00),
  (2, 4, 1, 45.00, 45.00),
  (3, 7, 1, 42.00, 42.00),
  (3, 8, 1, 20.00, 20.00);

UPDATE ordenes o
   SET total = (SELECT COALESCE(SUM(d.subtotal), 0) FROM detalle_orden d WHERE d.id_orden = o.id_orden);