<?php
require __DIR__ . DIRECTORY_SEPARATOR . 'common.php';
api_start_session();

function admin_current_user(PDO $db): ?array
{
    if (!isset($_SESSION['admin']) || !is_array($_SESSION['admin'])) {
        return null;
    }

    $adminId = filter_var($_SESSION['admin']['id'] ?? null, FILTER_VALIDATE_INT);
    if ($adminId === false || $adminId === null || $adminId < 1) {
        unset($_SESSION['admin']);
        return null;
    }

    $statement = $db->prepare('SELECT id FROM admin_users WHERE id = :id LIMIT 1');
    $statement->execute(['id' => $adminId]);
    $admin = $statement->fetch();
    if (!$admin) {
        unset($_SESSION['admin']);
        return null;
    }

    return ['id' => (int) $admin['id'], 'name' => 'ผู้ดูแลระบบ'];
}

function admin_set_authenticated_user(array $admin): void
{
    session_regenerate_id(true);
    $_SESSION['admin'] = ['id' => (int) $admin['id']];
    $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
}

function admin_valid_pin(string $pin): bool
{
    return preg_match('/\A[0-9]{8,32}\z/', $pin) === 1;
}

function admin_require_user(PDO $db): array
{
    $admin = admin_current_user($db);
    if ($admin === null) {
        api_json(['error' => 'กรุณาเข้าสู่ระบบแอดมินก่อนดำเนินการ'], 401);
    }
    return $admin;
}

$method = $_SERVER['REQUEST_METHOD'] ?? '';
$db = api_database();

if ($method === 'GET') {
    $admin = admin_current_user($db);
    if ($admin === null) {
        $hasAdmin = (bool) $db->query('SELECT 1 FROM admin_users LIMIT 1')->fetchColumn();
        api_json([
            'authenticated' => false,
            'setupRequired' => !$hasAdmin,
            'csrfToken' => $_SESSION['csrf_token'],
        ]);
    }

    $counts = $db->query('SELECT status, COUNT(*) AS order_count FROM orders GROUP BY status')->fetchAll();
    $stats = ['total' => 0, 'received' => 0, 'preparing' => 0, 'delivering' => 0, 'completed' => 0];
    foreach ($counts as $count) {
        $status = (string) $count['status'];
        $quantity = (int) $count['order_count'];
        $stats['total'] += $quantity;
        if (array_key_exists($status, $stats) && $status !== 'total') {
            $stats[$status] = $quantity;
        }
    }
    $today = $db->query(
        'SELECT COUNT(*) AS order_count, COALESCE(SUM(total), 0) AS order_value
         FROM orders
         WHERE created_at >= CURRENT_DATE AND created_at < CURRENT_DATE + INTERVAL 1 DAY'
    )->fetch();
    $stats['todayOrders'] = (int) $today['order_count'];
    $stats['todayValue'] = (int) $today['order_value'];

    $orders = $db->query(
        'SELECT id, code, customer_name, phone, address, payment_method, total, status, created_at
         FROM orders ORDER BY created_at DESC LIMIT 100'
    )->fetchAll();

    $orderIds = array_map(static function (array $order): int {
        return (int) $order['id'];
    }, $orders);
    $itemsByOrder = [];
    if ($orderIds) {
        $placeholders = implode(',', array_fill(0, count($orderIds), '?'));
        $itemsStatement = $db->prepare(
            'SELECT order_id, name, unit_price, quantity
             FROM order_items WHERE order_id IN (' . $placeholders . ') ORDER BY id'
        );
        $itemsStatement->execute($orderIds);
        foreach ($itemsStatement->fetchAll() as $item) {
            $orderId = (int) $item['order_id'];
            $itemsByOrder[$orderId][] = [
                'name' => $item['name'],
                'unit_price' => (int) $item['unit_price'],
                'quantity' => (int) $item['quantity'],
            ];
        }
    }

    foreach ($orders as &$order) {
        $order['total'] = (int) $order['total'];
        $order['items'] = $itemsByOrder[(int) $order['id']] ?? [];
        unset($order['id']);
    }
    unset($order);

    api_json([
        'authenticated' => true,
        'admin' => $admin,
        'csrfToken' => $_SESSION['csrf_token'],
        'stats' => $stats,
        'orders' => $orders,
    ]);
}

if ($method !== 'POST') {
    header('Allow: GET, POST');
    api_json(['error' => 'รูปแบบคำขอไม่ถูกต้อง'], 405);
}

api_require_csrf();
$data = api_request_data();
$action = $data['action'] ?? '';

if ($action === 'reset_pin') {
    $remoteAddress = $_SERVER['REMOTE_ADDR'] ?? '';
    if (!in_array($remoteAddress, ['127.0.0.1', '::1'], true)) {
        api_json(['error' => 'รีเซ็ต PIN ได้จากเครื่องเซิร์ฟเวอร์เท่านั้น'], 403);
    }

    $pin = (string) ($data['pin'] ?? '');
    $confirmPin = (string) ($data['confirmPin'] ?? '');
    if (!admin_valid_pin($pin) || !hash_equals($pin, $confirmPin)) {
        api_json(['error' => 'PIN ต้องเป็นตัวเลข 8 ถึง 32 หลักและต้องยืนยันให้ตรงกัน'], 422);
    }

    $statement = $db->query('SELECT id FROM admin_users ORDER BY id ASC LIMIT 1');
    $admin = $statement->fetch();
    if (!$admin) {
        api_json(['error' => 'ยังไม่มีบัญชีแอดมิน กรุณาตั้งค่าบัญชีครั้งแรก'], 404);
    }

    $update = $db->prepare('UPDATE admin_users SET password_hash = :password_hash WHERE id = :id');
    $update->execute([
        'password_hash' => password_hash($pin, PASSWORD_DEFAULT),
        'id' => $admin['id'],
    ]);
    $clearAttempts = $db->prepare('DELETE FROM admin_login_attempts WHERE ip_address = :ip_address');
    $clearAttempts->execute(['ip_address' => $remoteAddress]);
    $admin['name'] = 'ผู้ดูแลระบบ';
    admin_set_authenticated_user($admin);
    api_json([
        'message' => 'ตั้ง PIN แอดมินใหม่แล้ว',
        'authenticated' => true,
        'admin' => admin_current_user($db),
        'csrfToken' => $_SESSION['csrf_token'],
    ]);
}

if ($action === 'setup') {
    $remoteAddress = $_SERVER['REMOTE_ADDR'] ?? '';
    if (!in_array($remoteAddress, ['127.0.0.1', '::1'], true)) {
        api_json(['error' => 'การตั้งค่าแอดมินครั้งแรกทำได้จากเครื่องเซิร์ฟเวอร์เท่านั้น'], 403);
    }

    $lock = $db->query("SELECT GET_LOCK('gusto_admin_setup', 5)")->fetchColumn();
    if ((int) $lock !== 1) {
        api_json(['error' => 'กำลังตั้งค่าบัญชีแอดมิน กรุณาลองใหม่'], 503);
    }

    $hasAdmin = (bool) $db->query('SELECT 1 FROM admin_users LIMIT 1')->fetchColumn();
    if ($hasAdmin) {
        $db->query("SELECT RELEASE_LOCK('gusto_admin_setup')");
        api_json(['error' => 'ตั้งค่าบัญชีแอดมินไปแล้ว กรุณาเข้าสู่ระบบ'], 409);
    }

    $pin = (string) ($data['pin'] ?? '');
    $confirmPin = (string) ($data['confirmPin'] ?? '');
    if (!admin_valid_pin($pin) || !hash_equals($pin, $confirmPin)) {
        $db->query("SELECT RELEASE_LOCK('gusto_admin_setup')");
        api_json(['error' => 'PIN ต้องเป็นตัวเลข 8 ถึง 32 หลักและต้องยืนยันให้ตรงกัน'], 422);
    }

    try {
        $statement = $db->prepare('INSERT INTO admin_users (name, email, password_hash) VALUES (:name, :email, :password_hash)');
        $statement->execute([
            'name' => 'ผู้ดูแลระบบ',
            'email' => 'admin@local.invalid',
            'password_hash' => password_hash($pin, PASSWORD_DEFAULT),
        ]);
        $admin = ['id' => (int) $db->lastInsertId(), 'name' => 'ผู้ดูแลระบบ'];
    } catch (PDOException $exception) {
        $db->query("SELECT RELEASE_LOCK('gusto_admin_setup')");
        error_log('GUSTO admin setup failed: ' . $exception->getMessage());
        api_json(['error' => 'สร้างบัญชีแอดมินไม่สำเร็จ กรุณาลองใหม่'], 500);
    }

    $clearAttempts = $db->prepare('DELETE FROM admin_login_attempts WHERE ip_address = :ip_address');
    $clearAttempts->execute(['ip_address' => $remoteAddress]);
    $db->query("SELECT RELEASE_LOCK('gusto_admin_setup')");
    admin_set_authenticated_user($admin);
    api_json([
        'message' => 'สร้างบัญชีแอดมินสำเร็จ',
        'authenticated' => true,
        'admin' => admin_current_user($db),
        'csrfToken' => $_SESSION['csrf_token'],
    ], 201);
}

if ($action === 'login') {
    $pin = (string) ($data['pin'] ?? '');
    $remoteAddress = (string) ($_SERVER['REMOTE_ADDR'] ?? '');
    if (filter_var($remoteAddress, FILTER_VALIDATE_IP) === false) {
        api_json(['error' => 'ไม่สามารถยืนยันแหล่งที่มาของคำขอได้'], 400);
    }

    $attemptsQuery = $db->prepare(
        'SELECT attempts, window_started_at >= DATE_SUB(CURRENT_TIMESTAMP, INTERVAL 15 MINUTE) AS is_recent
         FROM admin_login_attempts WHERE ip_address = :ip_address LIMIT 1'
    );
    $attemptsQuery->execute(['ip_address' => $remoteAddress]);
    $attemptState = $attemptsQuery->fetch();
    if ($attemptState && (int) $attemptState['attempts'] >= 5 && (int) $attemptState['is_recent'] === 1) {
        api_json(['error' => 'กรอกรหัสผิดหลายครั้ง กรุณารอ 15 นาทีก่อนลองใหม่'], 429);
    }

    $statement = $db->query('SELECT id, name, email, password_hash FROM admin_users ORDER BY id ASC LIMIT 1');
    $admin = $statement->fetch();
    if (!admin_valid_pin($pin) || !$admin || !password_verify($pin, $admin['password_hash'])) {
        $recordFailure = $db->prepare(
            'INSERT INTO admin_login_attempts (ip_address, attempts, window_started_at)
             VALUES (:ip_address, 1, CURRENT_TIMESTAMP)
             ON DUPLICATE KEY UPDATE
               attempts = IF(window_started_at < DATE_SUB(CURRENT_TIMESTAMP, INTERVAL 15 MINUTE), 1, attempts + 1),
               window_started_at = IF(window_started_at < DATE_SUB(CURRENT_TIMESTAMP, INTERVAL 15 MINUTE), CURRENT_TIMESTAMP, window_started_at)'
        );
        $recordFailure->execute(['ip_address' => $remoteAddress]);
        $attemptsQuery->execute(['ip_address' => $remoteAddress]);
        $attemptState = $attemptsQuery->fetch();
        if ($attemptState && (int) $attemptState['attempts'] >= 5) {
            api_json(['error' => 'กรอกรหัสผิดหลายครั้ง กรุณารอ 15 นาทีก่อนลองใหม่'], 429);
        }
        api_json(['error' => 'PIN แอดมินไม่ถูกต้อง'], 401);
    }

    $clearAttempts = $db->prepare('DELETE FROM admin_login_attempts WHERE ip_address = :ip_address');
    $clearAttempts->execute(['ip_address' => $remoteAddress]);
    if (password_needs_rehash($admin['password_hash'], PASSWORD_DEFAULT)) {
        $update = $db->prepare('UPDATE admin_users SET password_hash = :password_hash WHERE id = :id');
        $update->execute([
            'password_hash' => password_hash($pin, PASSWORD_DEFAULT),
            'id' => $admin['id'],
        ]);
    }
    $updateLogin = $db->prepare('UPDATE admin_users SET last_login_at = CURRENT_TIMESTAMP WHERE id = :id');
    $updateLogin->execute(['id' => $admin['id']]);

    admin_set_authenticated_user($admin);
    api_json([
        'message' => 'เข้าสู่ระบบแอดมินสำเร็จ',
        'authenticated' => true,
        'admin' => admin_current_user($db),
        'csrfToken' => $_SESSION['csrf_token'],
    ]);
}

if ($action === 'logout') {
    admin_require_user($db);
    unset($_SESSION['admin']);
    session_regenerate_id(true);
    $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
    api_json([
        'message' => 'ออกจากระบบแอดมินแล้ว',
        'authenticated' => false,
        'csrfToken' => $_SESSION['csrf_token'],
    ]);
}

if ($action === 'update_order_status') {
    admin_require_user($db);
    $code = strtoupper(trim((string) ($data['code'] ?? '')));
    $status = (string) ($data['status'] ?? '');
    $allowedStatuses = ['received', 'preparing', 'delivering', 'completed'];
    if (!preg_match('/\AGU-[A-F0-9]{16}\z/', $code) || !in_array($status, $allowedStatuses, true)) {
        api_json(['error' => 'ข้อมูลสถานะคำสั่งซื้อไม่ถูกต้อง'], 422);
    }

    $exists = $db->prepare('SELECT 1 FROM orders WHERE code = :code LIMIT 1');
    $exists->execute(['code' => $code]);
    if (!$exists->fetchColumn()) {
        api_json(['error' => 'ไม่พบคำสั่งซื้อที่ระบุ'], 404);
    }
    $update = $db->prepare('UPDATE orders SET status = :status WHERE code = :code');
    $update->execute(['status' => $status, 'code' => $code]);
    api_json(['message' => 'อัปเดตสถานะคำสั่งซื้อแล้ว']);
}

api_json(['error' => 'ไม่พบคำสั่งที่ร้องขอ'], 400);
