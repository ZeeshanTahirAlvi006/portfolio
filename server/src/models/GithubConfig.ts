import mongoose, { Document, Schema } from 'mongoose';

export interface IGithubConfig extends Document {
  key: string;
  repoOrder: string[];
  featuredRepoName: string | null;
  hiddenRepoNames: string[];
  includeForks: boolean;
  includeArchived: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const githubConfigSchema = new Schema<IGithubConfig>(
  {
    key: {
      type: String,
      default: 'singleton',
      unique: true,
      immutable: true,
      required: true,
    },
    repoOrder: {
      type: [String],
      default: [],
    },
    featuredRepoName: {
      type: String,
      trim: true,
      lowercase: true,
      default: null,
    },
    hiddenRepoNames: {
      type: [String],
      default: [],
    },
    includeForks: {
      type: Boolean,
      default: false,
    },
    includeArchived: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
  }
);

export const GithubConfig = mongoose.model<IGithubConfig>('GithubConfig', githubConfigSchema);
