import dotenv from 'dotenv';
import mongoose from 'mongoose';
import { Profile } from '../src/models/Profile';
import { Project } from '../src/models/Project';

dotenv.config();

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/portfolio';
const CLOUD_NAME = process.env.CLOUDINARY_CLOUD_NAME || 'demo';

async function seedDemoData(): Promise<void> {
  try {
    console.log('[SeedDemo] Connecting to MongoDB...');
    await mongoose.connect(MONGODB_URI);

    // 1. Seed Singleton Profile
    console.log('[SeedDemo] Seeding Profile singleton...');
    await Profile.findOneAndUpdate(
      { key: 'singleton' },
      {
        $set: {
          key: 'singleton',
          fullName: 'Alex Vance',
          headline: 'Senior Fullstack Engineer & Distributed Systems Architect',
          bio: 'Crafting resilient high-throughput cloud platforms and elegant interactive user interfaces. Specializing in Node.js, TypeScript, React, and low-latency data pipelines.',
          avatarUrl: `https://res.cloudinary.com/${CLOUD_NAME}/image/upload/v1/portfolio/avatar/profile_sample.jpg`,
          resumeUrl: `https://res.cloudinary.com/${CLOUD_NAME}/raw/upload/v1/portfolio/resume/resume_sample.pdf`,
          socialLinks: [
            { platform: 'github', url: 'https://github.com' },
            { platform: 'linkedin', url: 'https://linkedin.com' },
            { platform: 'twitter', url: 'https://x.com' },
          ],
        },
      },
      { upsert: true, new: true, runValidators: true }
    );

    // 2. Clear existing demo projects
    console.log('[SeedDemo] Clearing existing projects...');
    await Project.deleteMany({});

    // 3. Seed Projects
    console.log('[SeedDemo] Seeding showcase projects...');
    const demoProjects = [
      {
        title: 'HyperScale Metrics Engine',
        slug: 'hyperscale-metrics-engine',
        description:
          'Distributed telemetry and real-time observability engine processing over 500,000 metrics per second with sub-5ms aggregation and live WebSocket streaming.',
        thumbnailUrl: `https://res.cloudinary.com/${CLOUD_NAME}/image/upload/v1/portfolio/thumbnails/metrics_engine.webp`,
        techStack: ['TypeScript', 'Express 5', 'MongoDB', 'Redis', 'Docker'],
        liveUrl: 'https://example.com/demo/metrics',
        repoUrl: 'https://github.com/example/hyperscale-metrics',
        isTop: true, // Featured top project
        order: 1,
      },
      {
        title: 'Aura Cloud Storage Engine',
        slug: 'aura-cloud-storage-engine',
        description:
          'Zero-knowledge encrypted direct-to-cloud asset delivery platform featuring presigned streaming, chunked uploads, and automated image format optimization.',
        thumbnailUrl: `https://res.cloudinary.com/${CLOUD_NAME}/image/upload/v1/portfolio/thumbnails/aura_storage.webp`,
        techStack: ['Node.js', 'React', 'Cloudinary', 'TypeScript', 'Tailwind CSS'],
        liveUrl: 'https://example.com/demo/aura',
        repoUrl: 'https://github.com/example/aura-storage',
        isTop: false,
        order: 2,
      },
      {
        title: 'Quantum Ledger Audit Platform',
        slug: 'quantum-ledger-audit-platform',
        description:
          'Tamper-evident immutable transaction ledger with cryptographic proof chains and automated compliance auditing for distributed financial transactions.',
        thumbnailUrl: `https://res.cloudinary.com/${CLOUD_NAME}/image/upload/v1/portfolio/thumbnails/quantum_ledger.webp`,
        techStack: ['TypeScript', 'MongoDB', 'Cryptography', 'Express'],
        liveUrl: 'https://example.com/demo/quantum',
        repoUrl: 'https://github.com/example/quantum-ledger',
        isTop: false,
        order: 3,
      },
      {
        title: 'Voxel Vector Canvas',
        slug: 'voxel-vector-canvas',
        description:
          'GPU-accelerated procedural canvas rendering engine supporting infinite zooming, spatial partitioning, and collaborative real-time editing.',
        thumbnailUrl: `https://res.cloudinary.com/${CLOUD_NAME}/image/upload/v1/portfolio/thumbnails/voxel_canvas.webp`,
        techStack: ['React', 'WebGL', 'TypeScript', 'Tailwind CSS'],
        liveUrl: 'https://example.com/demo/voxel',
        repoUrl: 'https://github.com/example/voxel-canvas',
        isTop: false,
        order: 4,
      },
    ];

    await Project.insertMany(demoProjects);

    console.log(`[SeedDemo] Successfully seeded Profile and ${demoProjects.length} projects.`);
    await mongoose.disconnect();
    process.exit(0);
  } catch (error) {
    console.error('[SeedDemo] Error seeding demo data:', error);
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
    process.exit(1);
  }
}

seedDemoData();
