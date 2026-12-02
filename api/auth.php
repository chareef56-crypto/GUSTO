<?php
require __DIR__ . DIRECTORY_SEPARATOR . 'common.php';
api_start_session();

$method = $_SERVER['REQUEST_METHOD'] ?? '';
if ($method === 'GET') {
    api_json([
        'authenticated' => api_current_user() !== null,
        'user' => api_current_user(),
        'csrfToken' => $_SESSION['csrf_token'],
    ]);
}
if ($method !== 'POST') {
    header('Allow: GET, POST');
    api_json(['error' => 'รูปแบบคำขอไม่ถูกต้อง'], 405);
}

api_require_csrf();
$data = api_request_data();
$action = $data['action'] ?? '';
$db = api_database();

if ($action === 'register') {
    $name = trim((string) ($data['name'] ?? ''));
    $email = strtolower(trim((string) ($data['email'] ?? '')));
    $password = (string) ($data['password'] ?? '');

    if ($name === '' || !preg_match('//u', $name) || api_text_length($name) > 120) {
        api_json(['error' => 'กรุณากรอกชื่อให้ถูกต้อง'], 422);
    }
    if (!filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($email) > 254) {
        api_json(['error' => 'กรุณากรอกอีเมลให้ถูกต้อง'], 422);
    }
    if (strlen($password) < 8 || strlen($password) > 72) {
        api_json(['error' => 'รหัสผ่านต้องมีความยาว 8 ถึง 72 ไบต์'], 422);
    }

    $statement = $db->prepare('INSERT INTO users (name, email, password_hash) VALUES (:name, :email, :password_hash)');
    try {
        $statement->execute([
            'name' => $name,
            'email' => $email,
            'password_hash' => password_hash($password, PASSWORD_DEFAULT),
        ]);
    } catch (PDOException $exception) {
        if ($exception->getCode() === '23000') {
            api_json(['error' => 'อีเมลนี้มีบัญชีอยู่แล้ว กรุณาเข้าสู่ระบบ'], 409);
        }
        error_log('GUSTO registration failed: ' . $exception->getMessage());
        api_json(['error' => 'สมัครสมาชิกไม่สำเร็จ กรุณาลองใหม่'], 500);
    }

    $user = ['id' => (int) $db->lastInsertId(), 'name' => $name, 'email' => $email];
    api_set_authenticated_user($user);
    api_json([
        'message' => 'สมัครสมาชิกสำเร็จ',
        'authenticated' => true,
        'user' => $user,
        'csrfToken' => $_SESSION['csrf_token'],
    ], 201);
}

if ($action === 'login') {
    $email = strtolower(trim((string) ($data['email'] ?? '')));
    $password = (string) ($data['password'] ?? '');
    if (!filter_var($email, FILTER_VALIDATE_EMAIL) || $password === '') {
        api_json(['error' => 'อีเมลหรือรหัสผ่านไม่ถูกต้อง'], 401);
    }

    $statement = $db->prepare('SELECT id, name, email, password_hash FROM users WHERE email = :email LIMIT 1');
    $statement->execute(['email' => $email]);
    $user = $statement->fetch();
    if (!$user || !password_verify($password, $user['password_hash'])) {
        api_json(['error' => 'อีเมลหรือรหัสผ่านไม่ถูกต้อง'], 401);
    }

    if (password_needs_rehash($user['password_hash'], PASSWORD_DEFAULT)) {
        $update = $db->prepare('UPDATE users SET password_hash = :password_hash WHERE id = :id');
        $update->execute([
            'password_hash' => password_hash($password, PASSWORD_DEFAULT),
            'id' => $user['id'],
        ]);
    }

    api_set_authenticated_user($user);
    api_json([
        'message' => 'เข้าสู่ระบบสำเร็จ',
        'authenticated' => true,
        'user' => $_SESSION['user'],
        'csrfToken' => $_SESSION['csrf_token'],
    ]);
}

if ($action === 'request_password_reset') {
    $genericMessage = 'หากอีเมลนี้มีบัญชีอยู่ ระบบจะส่งลิงก์ตั้งรหัสผ่านใหม่ให้ทางอีเมล';
    $email = strtolower(trim((string) ($data['email'] ?? '')));
    $mailFrom = GUSTO_MAIL_FROM;
    $appUrl = parse_url(GUSTO_APP_URL);
    if (!filter_var($mailFrom, FILTER_VALIDATE_EMAIL)
        || !is_array($appUrl)
        || !in_array($appUrl['scheme'] ?? '', ['http', 'https'], true)
        || empty($appUrl['host'])) {
        error_log('GUSTO password reset is not configured with a valid app URL and sender address.');
        api_json(['error' => 'ระบบรีเซ็ตรหัสผ่านยังตั้งค่าไม่ครบ กรุณาติดต่อผู้ดูแลระบบ'], 503);
    }

    if (!filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($email) > 254) {
        api_json(['message' => $genericMessage]);
    }

    try {
        $db->exec("DELETE FROM password_reset_tokens WHERE created_at < DATE_SUB(CURRENT_TIMESTAMP, INTERVAL 1 DAY)");
        $db->beginTransaction();
        $statement = $db->prepare('SELECT id, email FROM users WHERE email = :email LIMIT 1 FOR UPDATE');
        $statement->execute(['email' => $email]);
        $user = $statement->fetch();
        if (!$user) {
            $db->commit();
            api_json(['message' => $genericMessage]);
        }

        $rateLimit = $db->prepare('SELECT id FROM password_reset_tokens WHERE user_id = :user_id AND created_at >= DATE_SUB(CURRENT_TIMESTAMP, INTERVAL 1 MINUTE) LIMIT 1');
        $rateLimit->execute(['user_id' => $user['id']]);
        if ($rateLimit->fetch()) {
            $db->commit();
            api_json(['message' => $genericMessage]);
        }

        $token = bin2hex(random_bytes(32));
        $tokenHash = hash('sha256', $token);
        $saveToken = $db->prepare(
            'INSERT INTO password_reset_tokens (user_id, token_hash, expires_at)
             VALUES (:user_id, :token_hash, DATE_ADD(CURRENT_TIMESTAMP, INTERVAL 1 HOUR))
             ON DUPLICATE KEY UPDATE token_hash = VALUES(token_hash), expires_at = VALUES(expires_at), created_at = CURRENT_TIMESTAMP'
        );
        $saveToken->execute([
            'user_id' => $user['id'],
            'token_hash' => $tokenHash,
        ]);
        $db->commit();

        $resetUrl = GUSTO_APP_URL . '/reset-password.html?token=' . rawurlencode($token);
        $body = "มีคำขอตั้งรหัสผ่านใหม่สำหรับบัญชี GUSTO ของคุณ\n\n"
            . "เปิดลิงก์นี้เพื่อตั้งรหัสผ่านใหม่ภายใน 1 ชั่วโมง:\n"
            . $resetUrl . "\n\n"
            . "หากคุณไม่ได้ร้องขอ สามารถละเว้นอีเมลฉบับนี้ได้";
        $headers = [
            'From: GUSTO Italian Kitchen <' . $mailFrom . '>',
            'MIME-Version: 1.0',
            'Content-Type: text/plain; charset=UTF-8',
        ];
        $mailWarning = null;
        set_error_handler(static function (int $severity, string $message) use (&$mailWarning): bool {
            $mailWarning = $message;
            return true;
        }, E_WARNING);
        try {
            $mailSent = mail($user['email'], 'GUSTO password reset', $body, implode("\r\n", $headers));
        } finally {
            restore_error_handler();
        }
        if (!$mailSent) {
            $deliveryError = $mailWarning === null ? '' : ': ' . $mailWarning;
            error_log('GUSTO password reset email delivery failed for user ID ' . (int) $user['id'] . $deliveryError);
        }
    } catch (PDOException $exception) {
        if ($db->inTransaction()) {
            $db->rollBack();
        }
        error_log('GUSTO password reset request failed: ' . $exception->getMessage());
        api_json(['error' => 'ระบบรีเซ็ตรหัสผ่านทำรายการไม่ได้ กรุณาลองใหม่ภายหลัง'], 503);
    }

    api_json(['message' => $genericMessage]);
}

if ($action === 'reset_password') {
    $token = (string) ($data['token'] ?? '');
    $password = (string) ($data['password'] ?? '');
    if (!preg_match('/\A[a-f0-9]{64}\z/', $token)) {
        api_json(['error' => 'ลิงก์รีเซ็ตรหัสผ่านไม่ถูกต้องหรือหมดอายุแล้ว'], 422);
    }
    if (strlen($password) < 8 || strlen($password) > 72) {
        api_json(['error' => 'รหัสผ่านต้องมีความยาว 8 ถึง 72 ไบต์'], 422);
    }

    try {
        $db->beginTransaction();
        $statement = $db->prepare(
            'SELECT id, user_id FROM password_reset_tokens
             WHERE token_hash = :token_hash AND expires_at > CURRENT_TIMESTAMP
             LIMIT 1 FOR UPDATE'
        );
        $statement->execute(['token_hash' => hash('sha256', $token)]);
        $reset = $statement->fetch();
        if (!$reset) {
            $db->commit();
            api_json(['error' => 'ลิงก์รีเซ็ตรหัสผ่านไม่ถูกต้องหรือหมดอายุแล้ว'], 422);
        }

        $updatePassword = $db->prepare('UPDATE users SET password_hash = :password_hash WHERE id = :user_id');
        $updatePassword->execute([
            'password_hash' => password_hash($password, PASSWORD_DEFAULT),
            'user_id' => $reset['user_id'],
        ]);
        $deleteToken = $db->prepare('DELETE FROM password_reset_tokens WHERE id = :id');
        $deleteToken->execute(['id' => $reset['id']]);
        $db->commit();

        $_SESSION = [];
        session_regenerate_id(true);
        $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
        api_json([
            'message' => 'ตั้งรหัสผ่านใหม่สำเร็จ กรุณาเข้าสู่ระบบด้วยรหัสผ่านใหม่',
            'authenticated' => false,
            'user' => null,
            'csrfToken' => $_SESSION['csrf_token'],
        ]);
    } catch (PDOException $exception) {
        if ($db->inTransaction()) {
            $db->rollBack();
        }
        error_log('GUSTO password reset failed: ' . $exception->getMessage());
        api_json(['error' => 'ตั้งรหัสผ่านใหม่ไม่สำเร็จ กรุณาลองอีกครั้ง'], 500);
    }
}

if ($action === 'logout') {
    $_SESSION = [];
    session_regenerate_id(true);
    $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
    api_json([
        'message' => 'ออกจากระบบแล้ว',
        'authenticated' => false,
        'user' => null,
        'csrfToken' => $_SESSION['csrf_token'],
    ]);
}

api_json(['error' => 'ไม่พบคำสั่งที่ร้องขอ'], 400);
