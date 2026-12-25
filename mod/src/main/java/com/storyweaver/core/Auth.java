package com.storyweaver.core;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.HexFormat;

/** Bearer-token helpers for the local bridge. Pure JDK so it can be unit-tested. */
public final class Auth {
    private static final SecureRandom RANDOM = new SecureRandom();

    private Auth() {
    }

    /** Extracts the token from an Authorization header ("Bearer <token>"), or null. */
    public static String bearer(String authorizationHeader) {
        if (authorizationHeader == null) {
            return null;
        }
        String header = authorizationHeader.trim();
        if (header.length() < 7 || !header.regionMatches(true, 0, "Bearer ", 0, 7)) {
            return null;
        }
        String token = header.substring(7).trim();
        return token.isEmpty() ? null : token;
    }

    /** Constant-time comparison; anything empty or null never matches. */
    public static boolean tokenEquals(String provided, String expected) {
        if (provided == null || expected == null || provided.isEmpty() || expected.isEmpty()) {
            return false;
        }
        return MessageDigest.isEqual(provided.getBytes(StandardCharsets.UTF_8), expected.getBytes(StandardCharsets.UTF_8));
    }

    public static boolean authorized(String authorizationHeader, String expectedToken) {
        return tokenEquals(bearer(authorizationHeader), expectedToken);
    }

    /** 32 hex chars from a CSPRNG, used as the default bridge token. */
    public static String randomToken() {
        byte[] bytes = new byte[16];
        RANDOM.nextBytes(bytes);
        return HexFormat.of().formatHex(bytes);
    }
}
