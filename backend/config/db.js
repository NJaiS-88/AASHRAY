const mongoose = require('mongoose');

const connectDB = async () => {
    const primaryUri = process.env.MONGODB_URI || process.env.MONGO_URI;
    const localUri = 'mongodb://127.0.0.1:27017/aashray';
    const User = require('../models/user.model');

    if (!primaryUri) {
        console.log('No MONGODB_URI provided. Connecting to local MongoDB at ' + localUri);
        await mongoose.connect(localUri, { serverSelectionTimeoutMS: 5000 });
        console.log('MongoDB connected successfully (local)');
        await User.syncIndexes();
        console.log('Indexes synchronized (local)');
        return;
    }

    try {
        await mongoose.connect(primaryUri, { serverSelectionTimeoutMS: 5000 });
        console.log('MongoDB connected successfully to primary database');
        await User.syncIndexes();
        console.log('Indexes synchronized');
    } catch (error) {
        console.warn(`Primary MongoDB connection error (${error.message}). Attempting local fallback at ${localUri}...`);
        await mongoose.connect(localUri, { serverSelectionTimeoutMS: 5000 });
        console.log('MongoDB connected successfully to local fallback at ' + localUri);
        await User.syncIndexes();
        console.log('Indexes synchronized (local)');
    }
};

module.exports = connectDB;
