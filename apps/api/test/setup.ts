// Runs before each test file's imports, so the app sees the test database,
// the mock AI provider and an isolated storage directory.
process.env.DATABASE_URL = 'postgres://coverlog:coverlog@localhost:5432/coverlog_test'
process.env.AI_PROVIDER = 'mock'
process.env.STORAGE_DIR = './data/test-documents'
process.env.NODE_ENV = 'test'
process.env.WEB_ORIGIN = 'http://localhost:5173'
