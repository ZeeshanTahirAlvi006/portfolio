import mongoose, { Document, Schema } from 'mongoose';

export interface ISocialLink {
  platform: string;
  url: string;
}

export interface IProfile extends Document {
  key: string;
  fullName: string;
  headline: string;
  bio: string;
  bioItems: string[];
  avatarUrl: string;
  resumeUrl: string;
  socialLinks: ISocialLink[];
  createdAt: Date;
  updatedAt: Date;
}

const socialLinkSchema = new Schema<ISocialLink>(
  {
    platform: { type: String, required: true, trim: true, lowercase: true },
    url: { type: String, required: true, trim: true },
  },
  { _id: false }
);

const profileSchema = new Schema<IProfile>(
  {
    key: {
      type: String,
      default: 'singleton',
      unique: true,
      immutable: true,
      required: true,
    },
    fullName: {
      type: String,
      required: true,
      trim: true,
    },
    headline: {
      type: String,
      required: true,
      trim: true,
    },
    bio: {
      type: String,
      required: true,
      trim: true,
    },
    bioItems: {
      type: [String],
      default: [],
    },
    avatarUrl: {
      type: String,
      required: true,
      trim: true,
    },
    resumeUrl: {
      type: String,
      required: true,
      trim: true,
    },
    socialLinks: {
      type: [socialLinkSchema],
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

export const Profile = mongoose.model<IProfile>('Profile', profileSchema);
