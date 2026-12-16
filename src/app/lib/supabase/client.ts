
import { createClient } from "@/lib/supabase/server";
import { NextResponse } from "next/server";

export async function POST(request: Request) {
  try {
      const body = await request.json();

          const username = String(body.username ?? "").trim().toLowerCase();
              const password = String(body.password ?? "");

                  if (!/^[a-z0-9]{5,}$/.test(username)) {
                        return NextResponse.json(
                                { error: "Please enter a valid username." },
                                        { status: 400 }
                                              );
                                                  }

                                                      if (!password) {
                                                            return NextResponse.json(
                                                                    { error: "Please enter your password." },
                                                                            { status: 400 }
                                                                                  );
                                                                                      }

                                                                                          const internalEmail = `${username}@users.gamebook.invalid`;

                                                                                              const supabase = await createClient();

                                                                                                  const { error } = await supabase.auth.signInWithPassword({
                                                                                                        email: internalEmail,
                                                                                                              password,
                                                                                                                  });

                                                                                                                      if (error) {
                                                                                                                            return NextResponse.json(
                                                                                                                                    { error: "Incorrect username or password." },
                                                                                                                                            { status: 401 }
                                                                                                                                                  );
                                                                                                                                                      }

                                                                                                                                                          return NextResponse.json({
                                                                                                                                                                success: true,
                                                                                                                                                                      message: "Login successful!",
                                                                                                                                                                          });
                                                                                                                                                                            } catch {
                                                                                                                                                                                return NextResponse.json(
                                                                                                                                                                                      { error: "Something went wrong. Please try again." },
                                                                                                                                                                                            { status: 500 }
                                                                                                                                                                                                );
                                                                                                                                                                                                  }
                                                                                                                                                                                                  }
                                                                                                                                                                                                  