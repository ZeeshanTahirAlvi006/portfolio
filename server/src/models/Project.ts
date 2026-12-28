import mongoose, { Document, Schema } from 'mongoose';

export interface IProject extends Document {
  title: string;
  slug: string;
  description: string;
  thumbnailUrl: string;
  techStack: string[];
  liveUrl?: string;
  repoUrl?: string;
  isTop: boolean;
  order: number;
  createdAt: Date;
  updatedAt: Date;
}

const projectSchema = new Schema<IProject>(
  {
    title: {
      type: String,
      required: true,
      trim: true,
    },
    slug: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    description: {
      type: String,
      required: true,
      trim: true,
    },
    thumbnailUrl: {
      type: String,
      required: true,
      trim: true,
    },
    techStack: {
      type: [String],
      default: [],
    },
    liveUrl: {
      type: String,
      trim: true,
      default: '',
    },
    repoUrl: {
      type: String,
      trim: true,
      default: '',
    },
    isTop: {
      type: Boolean,
      default: false,
    },
    order: {
      type: Number,
      default: 0,
    },
  },
  {
    timestamps: true,
  }
);

// Indexes exactly as specified in prompt.md section 5:
projectSchema.index({ order: 1, createdAt: -1 });
projectSchema.index({ createdAt: -1 });
projectSchema.index(
  { isTop: 1 },
  { unique: true, partialFilterExpression: { isTop: true } }
);

export const Project = mongoose.model<IProject>('Project', projectSchema);
